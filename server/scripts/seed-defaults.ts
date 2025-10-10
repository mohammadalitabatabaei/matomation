import { prisma } from "../src/lib/prisma";

async function main() {
  await prisma.segment.upsert({
    where: { id: "seed-segment-all" },
    update: {},
    create: {
      id: "seed-segment-all",
      name: "All Users",
      description: "Default segment containing all users",
      definition: "DEFINE all_users WHERE TRUE",
    },
  });

  await prisma.template.upsert({
    where: { id: "seed-template-welcome" },
    update: {},
    create: {
      id: "seed-template-welcome",
      name: "Welcome Email",
      channel: "EMAIL",
      type: "marketing",
      subject: "Welcome!",
      body: {
        html: "<h1>Hello {{firstName}}</h1><p>Welcome to PMA.</p>",
        text: "Welcome to PMA",
      },
    },
  });

  console.log("Defaults seeded");
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
