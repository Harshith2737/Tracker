import { PrismaClient, Role, PersonType } from '@prisma/client';
const prisma = new PrismaClient();

async function main() {
  const tenant = await prisma.tenant.upsert({ where: { slug: 'demo-campus' }, update: {}, create: { name: 'Demo Smart Campus', slug: 'demo-campus' } });
  const admin = await prisma.user.upsert({ where: { tenantId_email: { tenantId: tenant.id, email: 'admin@demo-campus.local' } }, update: {}, create: { tenantId: tenant.id, email: 'admin@demo-campus.local', displayName: 'Campus Administrator', role: Role.TENANT_ADMIN, personType: PersonType.ADMIN } });
  const campus = await prisma.campus.upsert({ where: { tenantId_code: { tenantId: tenant.id, code: 'MAIN' } }, update: {}, create: { tenantId: tenant.id, name: 'Main Campus', code: 'MAIN', address: 'Demo Campus' } });
  const department = await prisma.department.upsert({ where: { tenantId_code: { tenantId: tenant.id, code: 'CSE' } }, update: {}, create: { tenantId: tenant.id, campusId: campus.id, name: 'Computer Science & Engineering', code: 'CSE' } });
  const program = await prisma.program.upsert({ where: { tenantId_code: { tenantId: tenant.id, code: 'CSD' } }, update: {}, create: { tenantId: tenant.id, departmentId: department.id, name: 'B.Tech Computer Science & Design', code: 'CSD', degree: 'B.Tech', durationYears: 4 } });
  const year = await prisma.academicYear.upsert({ where: { tenantId_name: { tenantId: tenant.id, name: '2026-27' } }, update: {}, create: { tenantId: tenant.id, name: '2026-27', startDate: new Date('2026-07-01'), endDate: new Date('2027-06-30') } });
  const semester = await prisma.semester.upsert({ where: { academicYearId_code: { academicYearId: year.id, code: 'S1' } }, update: {}, create: { academicYearId: year.id, name: 'Semester 1', code: 'S1', startDate: new Date('2026-07-01'), endDate: new Date('2026-12-31') } });
  const building = await prisma.building.upsert({ where: { campusId_code: { campusId: campus.id, code: 'ENG' } }, update: {}, create: { campusId: campus.id, name: 'Engineering Block', code: 'ENG' } });
  const floor = await prisma.floor.upsert({ where: { buildingId_level: { buildingId: building.id, level: 0 } }, update: {}, create: { buildingId: building.id, name: 'Ground Floor', level: 0 } });
  const room = await prisma.room.upsert({ where: { floorId_code: { floorId: floor.id, code: 'LAB01' } }, update: {}, create: { floorId: floor.id, name: 'Computer Lab 01', code: 'LAB01', capacity: 60, type: 'LAB' } });
  const course = await prisma.course.upsert({ where: { tenantId_code: { tenantId: tenant.id, code: 'CS101' } }, update: {}, create: { tenantId: tenant.id, departmentId: department.id, name: 'Data Structures', code: 'CS101', credits: 4 } });
  const section = await prisma.section.upsert({ where: { tenantId_courseId_academicYearId_semesterId_name: { tenantId: tenant.id, courseId: course.id, academicYearId: year.id, semesterId: semester.id, name: 'CSD-A' } }, update: {}, create: { tenantId: tenant.id, courseId: course.id, academicYearId: year.id, semesterId: semester.id, programId: program.id, name: 'CSD-A', capacity: 60 } });
  const studentUser = await prisma.user.upsert({ where: { tenantId_email: { tenantId: tenant.id, email: 'student@demo-campus.local' } }, update: {}, create: { tenantId: tenant.id, email: 'student@demo-campus.local', displayName: 'Demo Student', role: Role.STUDENT, personType: PersonType.STUDENT } });
  const student = await prisma.student.upsert({ where: { userId: studentUser.id }, update: {}, create: { tenantId: tenant.id, userId: studentUser.id, studentNumber: 'CSD26001', programId: program.id, admissionYear: 2026 } });
  await prisma.enrollment.upsert({ where: { studentId_sectionId: { studentId: student.id, sectionId: section.id } }, update: {}, create: { studentId: student.id, sectionId: section.id } });
  await prisma.device.upsert({ where: { tenantId_serialNumber: { tenantId: tenant.id, serialNumber: 'DEV-DEMO-001' } }, update: {}, create: { tenantId: tenant.id, name: 'Main Gate Gateway', type: 'BLE_GATEWAY', serialNumber: 'DEV-DEMO-001' } });
  await prisma.asset.upsert({ where: { tenantId_tag: { tenantId: tenant.id, tag: 'AST-LAB-001' } }, update: {}, create: { tenantId: tenant.id, tag: 'AST-LAB-001', name: 'Lab Projector', category: 'AV' } });
  console.log(JSON.stringify({ tenantId: tenant.id, adminUserId: admin.id, studentUserId: studentUser.id }, null, 2));
}
main().finally(() => prisma.$disconnect());
