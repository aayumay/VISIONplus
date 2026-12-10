import { prisma } from '../../config/prisma.js';
import { serializePrescription } from '../prescriptions/prescriptions.serializer.js';
import { listUpcomingReviews } from '../prescriptions/prescriptions.service.js';

export async function getDashboardStats() {
  const [totalCustomers, totalPrescriptions, recentCustomers, upcomingReviews] =
    await Promise.all([
      prisma.customer.count({
        where: { archivedAt: null },
      }),
      prisma.prescription.count({
        where: {
          customer: { archivedAt: null },
        },
      }),
      prisma.customer.findMany({
        where: { archivedAt: null },
        orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }],
        take: 8,
        include: {
          prescriptions: {
            orderBy: [{ prescriptionDate: 'desc' }, { createdAt: 'desc' }],
            take: 1,
          },
          _count: {
            select: {
              prescriptions: true,
              visits: true,
              notes: true,
              attachments: true,
            },
          },
        },
      }),
      listUpcomingReviews(30, 15),
    ]);

  return {
    totalCustomers,
    totalPrescriptions,
    recentCustomers: recentCustomers.map((customer) => {
      const { prescriptions, ...rest } = customer;
      return {
        ...rest,
        dateOfBirth: rest.dateOfBirth
          ? rest.dateOfBirth.toISOString().slice(0, 10)
          : null,
        archivedAt: rest.archivedAt ? rest.archivedAt.toISOString() : null,
        createdAt: rest.createdAt.toISOString(),
        updatedAt: rest.updatedAt.toISOString(),
        latestPrescription: prescriptions[0]
          ? serializePrescription(prescriptions[0])
          : null,
      };
    }),
    upcomingReviews,
  };
}
