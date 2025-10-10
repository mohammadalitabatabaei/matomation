import { PrismaClient, Channel } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  await prisma.segment.upsert({
    where: { id: "seed-segment-all" },
    update: {},
    create: {
      id: "seed-segment-all",
      name: "All Users",
      description: "All known users",
      definition: "DEFINE all_users WHERE TRUE",
    },
  });

  await prisma.segment.upsert({
    where: { id: "seed-segment-tehran" },
    update: {},
    create: {
      id: "seed-segment-tehran",
      name: "Tehran Users",
      description: "Users located in Tehran",
      definition: "DEFINE tehran_users WHERE ATTRIBUTE 'city' = 'Tehran'",
      metadata: {
        filters: {
          city: "Tehran",
        },
      },
    },
  });

  await prisma.template.upsert({
    where: { id: "seed-template-email-welcome" },
    update: {},
    create: {
      id: "seed-template-email-welcome",
      name: "Welcome Email",
      channel: "EMAIL",
      type: "marketing",
      subject: "Welcome to PMA",
      body: {
        html: "<h1>سلام {{fullName}}</h1><p>به PMA خوش آمدید.</p>",
        text: "سلام! به PMA خوش آمدید.",
      },
    },
  });

  await prisma.template.upsert({
    where: { id: "seed-template-sms-promo" },
    update: {},
    create: {
      id: "seed-template-sms-promo",
      name: "Promo SMS",
      channel: "SMS",
      type: "marketing",
      body: {
        text: "{{fullName}} عزیز، کد تخفیف ویژه امروز: PMA20",
      },
    },
  });

  const users = [
    {
      email: "laleh@example.com",
      phone: "+989121111111",
      timezone: "Asia/Tehran",
      locale: "fa-IR",
      attributes: {
        firstName: "لاله",
        lastName: "رضایی",
        city: "Tehran",
        tags: ["vip"],
      },
      channels: [Channel.EMAIL, Channel.SMS],
    },
    {
      email: "david@example.com",
      phone: "+447000000000",
      timezone: "Europe/London",
      locale: "en-GB",
      attributes: {
        firstName: "David",
        lastName: "Miles",
        city: "London",
        tags: ["loyal"],
      },
      channels: [Channel.EMAIL, Channel.WEB_PUSH],
    },
    {
      email: "sara@example.com",
      phone: "+971500000000",
      timezone: "Asia/Dubai",
      locale: "en-US",
      attributes: {
        firstName: "Sara",
        lastName: "Al Farsi",
        city: "Dubai",
        tags: ["vip"],
      },
      channels: [Channel.EMAIL],
    },
  ];

  for (const user of users) {
    const created = await prisma.user.upsert({
      where: { email: user.email },
      update: {
        phone: user.phone,
        timezone: user.timezone,
        locale: user.locale,
        attributes: user.attributes as any,
      },
      create: {
        email: user.email,
        phone: user.phone,
        timezone: user.timezone,
        locale: user.locale,
        attributes: user.attributes as any,
      },
    });

    for (const channel of user.channels) {
      await prisma.userChannelPreference.upsert({
        where: { userId_channel: { userId: created.id, channel } },
        update: {
          reachable: true,
          consent: true,
        },
        create: {
          userId: created.id,
          channel,
          reachable: true,
          consent: true,
        },
      });
    }
  }
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
