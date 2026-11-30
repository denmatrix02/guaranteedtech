const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

async function main() {
  const existing = await prisma.promotion.findFirst({ where: { isActive: true } });
  const deadline = new Date("2026-12-15T22:59:59.000Z"); // 23:59:59 Africa/Lagos (UTC+1)

  if (existing) {
    const updated = await prisma.promotion.update({
      where: { id: existing.id },
      data: {
        title: "10% DISCOUNT ON HP ELITEBOOK 840 G3",
        bannerUrl: "/images/ui/promo_laptop.jpg",
        ctaLabel: "SHOP ELITEBOOK COLLECTION",
        ctaUrl: "/shop?category=laptops",
        endAt: deadline,
        countdownEnabled: true,
        isActive: true,
        discountValue: 10,
      },
    });
    console.log("Updated active promotion:", updated);
  } else {
    const created = await prisma.promotion.create({
      data: {
        title: "10% DISCOUNT ON HP ELITEBOOK 840 G3",
        slug: "hp-elitebook-840-g3-promo",
        bannerUrl: "/images/ui/promo_laptop.jpg",
        ctaLabel: "SHOP ELITEBOOK COLLECTION",
        ctaUrl: "/shop?category=laptops",
        endAt: deadline,
        countdownEnabled: true,
        isActive: true,
        discountValue: 10,
      },
    });
    console.log("Created active promotion:", created);
  }
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
