import { PrismaClient } from '../src/generated/prisma/index.js';
import bcrypt from "bcryptjs";

const prisma_Connector = new PrismaClient();

async function main() {
  await prisma_Connector.permission_master.createMany({
    data: [
      { name: 'Others', active: 'y', comp_code: 'all', p_type: 'permission' },
    ],
    skipDuplicates: true,
  });

  await prisma_Connector.on_duty_master.createMany({
    data: [
      { name: 'Others', active: 'y', comp_code: 'all' },
    ],
    skipDuplicates: true,
  });

  const adminRole = await prisma_Connector.role.upsert({
    where: { name: 'ADMIN@TLT' },
    update: {},
    create: {
      name: 'ADMIN@TLT',
      comp_code: 'TLT',
      active: 'Yes',
      default_role: false,
    },
  });

  const adminPageLinks = [
    'masters',
    'page_master',
    'ATTENDANCEREPORT',
    'USERANDROLES',
    'att_approval',
    'attendance_approval',
    'onduty_master',
    'onduty',
    'Att',
    'LOGIN',
    'HOME',
    'map',
    'SPLASH',
    'uinfo',
    'logs',
    'report',
    'm_permission',
    'onduty_report'
  ];
  const existingAdminPages = await prisma_Connector.role_on_page.findMany({
    where: { role_name: 'ADMIN@TLT' },
    select: { link: true },
  });
  const existingAdminLinks = new Set(existingAdminPages.map(page => page.link));
  const missingAdminPages = adminPageLinks
    .filter(link => !existingAdminLinks.has(link))
    .map(link => ({
      role_id: adminRole.id,
      role_name: 'ADMIN@TLT',
      link,
      read: true,
      create: true,
      edit: true,
      delete: true,
      is_default: true,
    }));
  if (missingAdminPages.length > 0) {
    await prisma_Connector.role_on_page.createMany({ data: missingAdminPages });
  }

  const saltRounds = 10;
  const hashedPassword = await bcrypt.hash("admin", saltRounds);

  await prisma_Connector.user.upsert({
    where: { user_name: "Admin" },
    update: {
      password: hashedPassword,
      id_card: "ADMIN001",
      is_admin: true,
      level: "admin",
      role_id: "ADMIN@TLT"
    },
    create: {
      user_name: "Admin",
      password: hashedPassword,
      is_admin: true,
      level: "admin",
      id_card: "ADMIN001",
      role_id: "ADMIN@TLT"
    },
  });

  const adminCompany = await prisma_Connector.company_code.findFirst({
    where: { id_card: "ADMIN001", company_code: "TLT", g_comp: "TLT" },
    select: { id: true },
  });
  if (!adminCompany) {
    await prisma_Connector.company_code.create({
      data: {
        id_card: "ADMIN001",
        company_code: "TLT",
        g_comp: "TLT",
        company_id: "1752723647679",
      },
    });
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma_Connector.$disconnect();
  });
