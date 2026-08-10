import Fastify, { FastifyReply, FastifyRequest } from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import { PrismaClient, Role } from '@prisma/client';
import { z } from 'zod';

const prisma = new PrismaClient();
const app = Fastify({ logger: true, trustProxy: true });

await app.register(helmet);
await app.register(cors, { origin: process.env.CORS_ORIGIN?.split(',') ?? false, credentials: true });
await app.register(rateLimit, { max: 300, timeWindow: '1 minute' });

declare module 'fastify' {
  interface FastifyRequest { auth?: { userId: string; tenantId: string; role: Role } }
}

const roleSchema = z.enum(['PLATFORM_ADMIN','TENANT_ADMIN','CAMPUS_ADMIN','FACULTY','MENTOR','STUDENT','OPERATIONS_VIEWER']);

async function authenticate(request: FastifyRequest, reply: FastifyReply) {
  const header = request.headers.authorization;
  if (!header?.startsWith('Bearer ')) return reply.code(401).send({ error: { code: 'UNAUTHENTICATED', message: 'Authentication required' } });
  const token = header.slice(7);
  // Production boundary: replace opaque development token lookup with OIDC/JWT verification.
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

app.get('/health', async () => ({ status: 'ok', service: 'smart-campus-api' }));
app.get('/ready', async (_request, reply) => {
  try { await prisma.$queryRaw`SELECT 1`; return { status: 'ready' }; }
  catch { return reply.code(503).send({ status: 'not_ready' }); }
});

app.get('/api/v1/me', { preHandler: authenticate }, async (request, reply) => {
  const auth = request.auth!;
  const user = await prisma.user.findUnique({ where: { id: auth.userId }, include: { student: true, employee: true } });
  if (!user) return reply.code(404).send({ error: { code: 'NOT_FOUND', message: 'User not found' } });
  return { data: { id: user.id, email: user.email, displayName: user.displayName, role: user.role, tenantId: user.tenantId, student: user.student, employee: user.employee } };
});

app.get('/api/v1/dashboard', { preHandler: [authenticate] }, async (request) => {
  const { tenantId } = request.auth!;
  const [students, employees, campuses, devices, assets] = await Promise.all([
    prisma.student.count({ where: { tenantId } }),
    prisma.employee.count({ where: { tenantId } }),
    prisma.campus.count({ where: { tenantId } }),
    prisma.device.count({ where: { tenantId } }),
    prisma.asset.count({ where: { tenantId } })
  ]);
  return { data: { students, employees, campuses, devices, assets } };
});

app.get('/api/v1/campuses', { preHandler: [authenticate] }, async (request) => {
  return { data: await prisma.campus.findMany({ where: { tenantId: request.auth!.tenantId }, include: { buildings: { include: { floors: { include: { rooms: true } } } } } }) };
});

const campusInput = z.object({ name: z.string().min(2).max(120), code: z.string().min(2).max(40), address: z.string().max(500).optional() });
app.post('/api/v1/campuses', { preHandler: [authenticate, requireRole('PLATFORM_ADMIN','TENANT_ADMIN','CAMPUS_ADMIN')] }, async (request, reply) => {
  const parsed = campusInput.safeParse(request.body);
  if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid campus payload', details: parsed.error.flatten() } });
  const campus = await prisma.campus.create({ data: { ...parsed.data, tenantId: request.auth!.tenantId } });
  return reply.code(201).send({ data: campus });
});

app.get('/api/v1/students', { preHandler: [authenticate] }, async (request) => {
  const students = await prisma.student.findMany({ where: { tenantId: request.auth!.tenantId }, include: { user: true, program: true } });
  return { data: students };
});

const studentInput = z.object({ email: z.string().email(), displayName: z.string().min(2).max(120), studentNumber: z.string().min(1).max(50), programId: z.string().optional(), admissionYear: z.number().int().min(1900).max(2200).optional() });
app.post('/api/v1/students', { preHandler: [authenticate, requireRole('PLATFORM_ADMIN','TENANT_ADMIN','CAMPUS_ADMIN')] }, async (request, reply) => {
  const parsed = studentInput.safeParse(request.body);
  if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid student payload', details: parsed.error.flatten() } });
  const { tenantId } = request.auth!;
  const existing = await prisma.user.findFirst({ where: { tenantId, email: parsed.data.email } });
  if (existing) return reply.code(409).send({ error: { code: 'CONFLICT', message: 'Email already exists' } });
  const program = parsed.data.programId ? await prisma.program.findFirst({ where: { id: parsed.data.programId, tenantId } }) : null;
  if (parsed.data.programId && !program) return reply.code(400).send({ error: { code: 'INVALID_REFERENCE', message: 'Program does not belong to this organization' } });
  const user = await prisma.user.create({ data: { tenantId, email: parsed.data.email, displayName: parsed.data.displayName, role: 'STUDENT', personType: 'STUDENT', student: { create: { tenantId, studentNumber: parsed.data.studentNumber, programId: program?.id, admissionYear: parsed.data.admissionYear } } }, include: { student: true } });
  return reply.code(201).send({ data: user });
});

app.get('/api/v1/courses', { preHandler: [authenticate] }, async (request) => ({ data: await prisma.course.findMany({ where: { tenantId: request.auth!.tenantId } }) }));
app.get('/api/v1/sections', { preHandler: [authenticate] }, async (request) => ({ data: await prisma.section.findMany({ where: { tenantId: request.auth!.tenantId }, include: { course: true, semester: true, academicYear: true, program: true } }) }));

app.get('/api/v1/devices', { preHandler: [authenticate] }, async (request) => ({ data: await prisma.device.findMany({ where: { tenantId: request.auth!.tenantId } }) }));
app.get('/api/v1/assets', { preHandler: [authenticate] }, async (request) => ({ data: await prisma.asset.findMany({ where: { tenantId: request.auth!.tenantId } }) }));
app.get('/api/v1/audit-events', { preHandler: [authenticate, requireRole('PLATFORM_ADMIN','TENANT_ADMIN')] }, async (request) => ({ data: await prisma.auditEvent.findMany({ where: { tenantId: request.auth!.tenantId }, orderBy: { createdAt: 'desc' }, take: 100 }) }));

app.setErrorHandler((error, _request, reply) => {
  app.log.error(error);
  return reply.code(500).send({ error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred' } });
});

const port = Number(process.env.PORT ?? 3000);
await app.listen({ port, host: process.env.HOST ?? '0.0.0.0' });
