import Fastify, { FastifyReply, FastifyRequest } from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import { PrismaClient, Role, AuditAction, AttendanceStatus, NotificationStatus } from '@prisma/client';
import { z } from 'zod';

const prisma = new PrismaClient();
const app = Fastify({ logger: true, trustProxy: true });

await app.register(helmet);
await app.register(cors, { origin: process.env.CORS_ORIGIN?.split(',') ?? false, credentials: true });
await app.register(rateLimit, { max: 300, timeWindow: '1 minute' });

declare module 'fastify' { interface FastifyRequest { auth?: { userId: string; tenantId: string; role: Role } } }

const roleSchema = z.enum(['PLATFORM_ADMIN','TENANT_ADMIN','CAMPUS_ADMIN','FACULTY','MENTOR','STUDENT','OPERATIONS_VIEWER']);
const adminRoles: Role[] = ['PLATFORM_ADMIN', 'TENANT_ADMIN', 'CAMPUS_ADMIN'];

async function authenticate(request: FastifyRequest, reply: FastifyReply) {
  const header = request.headers.authorization;
  if (!header?.startsWith('Bearer ')) return reply.code(401).send({ error: { code: 'UNAUTHENTICATED', message: 'Authentication required' } });
  const token = header.slice(7);
  if (!token.startsWith('dev_')) return reply.code(401).send({ error: { code: 'INVALID_TOKEN', message: 'Invalid access token' } });
  const user = await prisma.user.findFirst({ where: { id: token.slice(4), status: 'ACTIVE' } });
  if (!user) return reply.code(401).send({ error: { code: 'INVALID_TOKEN', message: 'Invalid access token' } });
  request.auth = { userId: user.id, tenantId: user.tenantId, role: user.role };
}

function requireRole(...roles: Role[]) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    if (!request.auth) return reply.code(401).send({ error: { code: 'UNAUTHENTICATED', message: 'Authentication required' } });
    if (!roles.includes(request.auth.role)) return reply.code(403).send({ error: { code: 'FORBIDDEN', message: 'Insufficient permissions' } });
  };
}

function pagination(request: FastifyRequest) {
  const q = request.query as Record<string, string | undefined>;
  const page = Math.max(1, Math.min(10000, Number(q.page ?? 1) || 1));
  const pageSize = Math.max(1, Math.min(100, Number(q.pageSize ?? 25) || 25));
  return { page, pageSize, skip: (page - 1) * pageSize, take: pageSize };
}

async function audit(request: FastifyRequest, action: AuditAction, resourceType: string, resourceId?: string, metadata?: unknown) {
  if (!request.auth) return;
  await prisma.auditEvent.create({ data: { tenantId: request.auth.tenantId, actorUserId: request.auth.userId, action, resourceType, resourceId, ipAddress: request.ip, userAgent: request.headers['user-agent'], metadata: metadata as object | undefined } });
}

const idParam = z.object({ id: z.string().min(1) });
app.get('/health', async () => ({ status: 'ok', service: 'smart-campus-api' }));
app.get('/ready', async (_request, reply) => { try { await prisma.$queryRaw`SELECT 1`; return { status: 'ready' }; } catch { return reply.code(503).send({ status: 'not_ready' }); } });

app.get('/api/v1/me', { preHandler: authenticate }, async (request, reply) => {
  const auth = request.auth!;
  const user = await prisma.user.findUnique({ where: { id: auth.userId }, include: { student: true, employee: true } });
  if (!user || user.tenantId !== auth.tenantId) return reply.code(404).send({ error: { code: 'NOT_FOUND', message: 'User not found' } });
  return { data: { id: user.id, email: user.email, displayName: user.displayName, role: user.role, tenantId: user.tenantId, student: user.student, employee: user.employee } };
});

app.get('/api/v1/dashboard', { preHandler: authenticate }, async (request) => {
  const { tenantId } = request.auth!;
  const [students, employees, campuses, devices, assets, unreadNotifications] = await Promise.all([
    prisma.student.count({ where: { tenantId } }), prisma.employee.count({ where: { tenantId } }), prisma.campus.count({ where: { tenantId } }),
    prisma.device.count({ where: { tenantId } }), prisma.asset.count({ where: { tenantId } }), prisma.notification.count({ where: { tenantId, status: { not: 'READ' } } })
  ]);
  return { data: { students, employees, campuses, devices, assets, unreadNotifications } };
});

const campusInput = z.object({ name: z.string().min(2).max(120), code: z.string().min(2).max(40), address: z.string().max(500).optional() });
app.get('/api/v1/campuses', { preHandler: authenticate }, async (request) => {
  const { page, pageSize, skip, take } = pagination(request); const where = { tenantId: request.auth!.tenantId };
  const [data, total] = await Promise.all([
    prisma.campus.findMany({ where, include: { buildings: { include: { floors: { include: { rooms: true } } } } }, skip, take, orderBy: { name: 'asc' } }),
    prisma.campus.count({ where })
  ]);
  return { data, meta: { page, pageSize, total, pages: Math.ceil(total / pageSize) } };
});
app.post('/api/v1/campuses', { preHandler: [authenticate, requireRole(...adminRoles)] }, async (request, reply) => {
  const parsed = campusInput.safeParse(request.body); if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid campus payload', details: parsed.error.flatten() } });
  const campus = await prisma.campus.create({ data: { ...parsed.data, tenantId: request.auth!.tenantId } }); await audit(request, 'CREATE', 'Campus', campus.id); return reply.code(201).send({ data: campus });
});

const departmentInput = z.object({ name: z.string().min(2).max(120), code: z.string().min(2).max(40), campusId: z.string().optional() });
app.get('/api/v1/departments', { preHandler: authenticate }, async (request) => ({ data: await prisma.department.findMany({ where: { tenantId: request.auth!.tenantId }, include: { campus: true, programs: true }, orderBy: { name: 'asc' } }) }));
app.post('/api/v1/departments', { preHandler: [authenticate, requireRole(...adminRoles)] }, async (request, reply) => {
  const parsed = departmentInput.safeParse(request.body); if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid department payload', details: parsed.error.flatten() } });
  const tenantId = request.auth!.tenantId;
  if (parsed.data.campusId && !(await prisma.campus.findFirst({ where: { id: parsed.data.campusId, tenantId } }))) return reply.code(400).send({ error: { code: 'INVALID_REFERENCE', message: 'Campus does not belong to this organization' } });
  const department = await prisma.department.create({ data: { ...parsed.data, tenantId } }); await audit(request, 'CREATE', 'Department', department.id); return reply.code(201).send({ data: department });
});

const studentInput = z.object({ email: z.string().email(), displayName: z.string().min(2).max(120), studentNumber: z.string().min(1).max(50), programId: z.string().optional(), admissionYear: z.number().int().min(1900).max(2200).optional() });
app.get('/api/v1/students', { preHandler: authenticate }, async (request) => {
  const { page, pageSize, skip, take } = pagination(request); const tenantId = request.auth!.tenantId;
  const [data, total] = await Promise.all([prisma.student.findMany({ where: { tenantId }, include: { user: true, program: true }, skip, take, orderBy: { studentNumber: 'asc' } }), prisma.student.count({ where: { tenantId } })]);
  return { data, meta: { page, pageSize, total, pages: Math.ceil(total / pageSize) } };
});
app.post('/api/v1/students', { preHandler: [authenticate, requireRole(...adminRoles)] }, async (request, reply) => {
  const parsed = studentInput.safeParse(request.body); if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid student payload', details: parsed.error.flatten() } });
  const { tenantId } = request.auth!;
  if (await prisma.user.findFirst({ where: { tenantId, email: parsed.data.email } })) return reply.code(409).send({ error: { code: 'CONFLICT', message: 'Email already exists' } });
  const program = parsed.data.programId ? await prisma.program.findFirst({ where: { id: parsed.data.programId, tenantId } }) : null;
  if (parsed.data.programId && !program) return reply.code(400).send({ error: { code: 'INVALID_REFERENCE', message: 'Program does not belong to this organization' } });
  const user = await prisma.user.create({ data: { tenantId, email: parsed.data.email, displayName: parsed.data.displayName, role: 'STUDENT', personType: 'STUDENT', student: { create: { tenantId, studentNumber: parsed.data.studentNumber, programId: program?.id, admissionYear: parsed.data.admissionYear } } }, include: { student: true } });
  await audit(request, 'CREATE', 'Student', user.student?.id); return reply.code(201).send({ data: user });
});

const employeeInput = z.object({ email: z.string().email(), displayName: z.string().min(2).max(120), employeeNumber: z.string().min(1).max(50), departmentId: z.string().optional(), designation: z.string().max(120).optional(), role: roleSchema.default('FACULTY') });
app.get('/api/v1/employees', { preHandler: authenticate }, async (request) => {
  const { page, pageSize, skip, take } = pagination(request); const tenantId = request.auth!.tenantId;
  const [data, total] = await Promise.all([prisma.employee.findMany({ where: { tenantId }, include: { user: true, department: true }, skip, take, orderBy: { employeeNumber: 'asc' } }), prisma.employee.count({ where: { tenantId } })]);
  return { data, meta: { page, pageSize, total, pages: Math.ceil(total / pageSize) } };
});
app.post('/api/v1/employees', { preHandler: [authenticate, requireRole(...adminRoles)] }, async (request, reply) => {
  const parsed = employeeInput.safeParse(request.body); if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid employee payload', details: parsed.error.flatten() } });
  const { tenantId } = request.auth!;
  if (parsed.data.role === 'STUDENT') return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Employee cannot have student role' } });
  if (parsed.data.departmentId && !(await prisma.department.findFirst({ where: { id: parsed.data.departmentId, tenantId } }))) return reply.code(400).send({ error: { code: 'INVALID_REFERENCE', message: 'Department does not belong to this organization' } });
  if (await prisma.user.findFirst({ where: { tenantId, email: parsed.data.email } })) return reply.code(409).send({ error: { code: 'CONFLICT', message: 'Email already exists' } });
  const user = await prisma.user.create({ data: { tenantId, email: parsed.data.email, displayName: parsed.data.displayName, role: parsed.data.role, personType: parsed.data.role === 'FACULTY' ? 'FACULTY' : 'STAFF', employee: { create: { tenantId, employeeNumber: parsed.data.employeeNumber, departmentId: parsed.data.departmentId, designation: parsed.data.designation } } }, include: { employee: true } });
  await audit(request, 'CREATE', 'Employee', user.employee?.id); return reply.code(201).send({ data: user });
});

app.get('/api/v1/courses', { preHandler: authenticate }, async (request) => ({ data: await prisma.course.findMany({ where: { tenantId: request.auth!.tenantId }, orderBy: { code: 'asc' } }) }));
app.get('/api/v1/sections', { preHandler: authenticate }, async (request) => ({ data: await prisma.section.findMany({ where: { tenantId: request.auth!.tenantId }, include: { course: true, semester: true, academicYear: true, program: true }, orderBy: { name: 'asc' } }) }));
app.get('/api/v1/schedules', { preHandler: authenticate }, async (request) => ({ data: await prisma.schedule.findMany({ where: { section: { tenantId: request.auth!.tenantId } }, include: { section: { include: { course: true } }, room: true }, orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }] }) }));

const attendanceInput = z.object({ studentId: z.string(), scheduleId: z.string(), date: z.coerce.date(), status: z.nativeEnum(AttendanceStatus), source: z.string().min(1).max(40).default('manual'), notes: z.string().max(500).optional() });
app.get('/api/v1/attendance', { preHandler: authenticate }, async (request) => ({ data: await prisma.attendanceRecord.findMany({ where: { student: { tenantId: request.auth!.tenantId } }, include: { student: { include: { user: true } }, schedule: { include: { section: { include: { course: true } }, room: true } } }, orderBy: { date: 'desc' }, take: 200 }) }));
app.post('/api/v1/attendance', { preHandler: [authenticate, requireRole('PLATFORM_ADMIN','TENANT_ADMIN','CAMPUS_ADMIN','FACULTY','MENTOR')] }, async (request, reply) => {
  const parsed = attendanceInput.safeParse(request.body); if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid attendance payload', details: parsed.error.flatten() } });
  const tenantId = request.auth!.tenantId;
  const [student, schedule] = await Promise.all([prisma.student.findFirst({ where: { id: parsed.data.studentId, tenantId } }), prisma.schedule.findFirst({ where: { id: parsed.data.scheduleId, section: { tenantId } } })]);
  if (!student || !schedule) return reply.code(400).send({ error: { code: 'INVALID_REFERENCE', message: 'Student or schedule does not belong to this organization' } });
  try { const record = await prisma.attendanceRecord.create({ data: { ...parsed.data, markedByUserId: request.auth!.userId } }); await audit(request, 'CREATE', 'AttendanceRecord', record.id, { source: parsed.data.source, status: parsed.data.status }); return reply.code(201).send({ data: record }); }
  catch { return reply.code(409).send({ error: { code: 'CONFLICT', message: 'Attendance already exists for this student, schedule and date' } }); }
});

app.get('/api/v1/devices', { preHandler: authenticate }, async (request) => ({ data: await prisma.device.findMany({ where: { tenantId: request.auth!.tenantId }, orderBy: { name: 'asc' } }) }));
app.get('/api/v1/assets', { preHandler: authenticate }, async (request) => ({ data: await prisma.asset.findMany({ where: { tenantId: request.auth!.tenantId }, include: { assignedTo: true }, orderBy: { tag: 'asc' } }) }));

const notificationInput = z.object({ recipientUserId: z.string(), title: z.string().min(1).max(160), body: z.string().min(1).max(5000), channel: z.string().min(2).max(30).default('in_app') });
app.get('/api/v1/notifications', { preHandler: authenticate }, async (request) => ({ data: await prisma.notification.findMany({ where: { tenantId: request.auth!.tenantId, recipientUserId: request.auth!.userId }, orderBy: { createdAt: 'desc' }, take: 100 }) }));
app.post('/api/v1/notifications', { preHandler: [authenticate, requireRole(...adminRoles)] }, async (request, reply) => {
  const parsed = notificationInput.safeParse(request.body); if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid notification payload', details: parsed.error.flatten() } });
  const tenantId = request.auth!.tenantId;
  if (!(await prisma.user.findFirst({ where: { id: parsed.data.recipientUserId, tenantId, status: 'ACTIVE' } }))) return reply.code(400).send({ error: { code: 'INVALID_REFERENCE', message: 'Recipient does not belong to this organization' } });
  const notification = await prisma.notification.create({ data: { ...parsed.data, tenantId, status: NotificationStatus.QUEUED } }); await audit(request, 'CREATE', 'Notification', notification.id); return reply.code(201).send({ data: notification });
});
app.post('/api/v1/notifications/:id/read', { preHandler: authenticate }, async (request, reply) => {
  const parsed = idParam.safeParse(request.params); if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid notification id' } });
  const notification = await prisma.notification.findFirst({ where: { id: parsed.data.id, tenantId: request.auth!.tenantId, recipientUserId: request.auth!.userId } });
  if (!notification) return reply.code(404).send({ error: { code: 'NOT_FOUND', message: 'Notification not found' } });
  return { data: await prisma.notification.update({ where: { id: notification.id }, data: { status: NotificationStatus.READ, readAt: new Date() } }) };
});

app.get('/api/v1/audit-events', { preHandler: [authenticate, requireRole('PLATFORM_ADMIN','TENANT_ADMIN')] }, async (request) => ({ data: await prisma.auditEvent.findMany({ where: { tenantId: request.auth!.tenantId }, orderBy: { createdAt: 'desc' }, take: 100 }) }));

app.setErrorHandler((error, _request, reply) => { app.log.error(error); return reply.code(500).send({ error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred' } }); });
const shutdown = async () => { await app.close(); await prisma.$disconnect(); };
process.once('SIGTERM', shutdown); process.once('SIGINT', shutdown);
const port = Number(process.env.PORT ?? 3000);
await app.listen({ port, host: process.env.HOST ?? '0.0.0.0' });
