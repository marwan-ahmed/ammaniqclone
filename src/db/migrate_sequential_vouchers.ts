import { db } from './index';
import { ledgerTransactions } from './schema';
import { eq, asc } from 'drizzle-orm';
import * as dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
dotenv.config({ path: '.env' });

async function migrateVouchers() {
  console.log('--- Starting Sequential Voucher & Receipt Number Migration ---');

  await db.transaction(async (tx) => {
    // 1. Fetch all transactions ordered chronologically
    const allTxs = await tx
      .select({
        id: ledgerTransactions.id,
        type: ledgerTransactions.type,
        referenceNo: ledgerTransactions.referenceNo,
        date: ledgerTransactions.date,
        description: ledgerTransactions.description,
      })
      .from(ledgerTransactions)
      .orderBy(asc(ledgerTransactions.date));

    console.log(`Found ${allTxs.length} ledger transactions to verify and renumber.`);

    // Group by category and assign clean sequential numbers starting from 1
    // Put founding deposits ('تأسيسي') first on the same day
    const depositTxs = allTxs
      .filter((t) => t.type === 'DEPOSIT')
      .sort((a, b) => {
        const tA = a.date ? new Date(a.date).getTime() : 0;
        const tB = b.date ? new Date(b.date).getTime() : 0;
        if (tA !== tB) return tA - tB;
        const aFound = a.description?.includes('تأسيسي') ? 0 : a.description?.includes('تغذية') ? 1 : 2;
        const bFound = b.description?.includes('تأسيسي') ? 0 : b.description?.includes('تغذية') ? 1 : 2;
        return aFound - bFound;
      });
    for (let i = 0; i < depositTxs.length; i++) {
      const newRef = String(i + 1);
      const t = depositTxs[i];
      let newDesc = t.description;
      if (t.description === '0000000000000000000' || t.description === '0000000000000000') {
        newDesc = 'إيداع رأس مال نقدي بحساب المستثمر';
      }
      console.log(`Renumbering deposit ${t.id}: ${t.referenceNo} -> ${newRef}`);
      await tx
        .update(ledgerTransactions)
        .set({ referenceNo: newRef, description: newDesc })
        .where(eq(ledgerTransactions.id, t.id));
    }

    const purchaseTxs = allTxs.filter((t) => t.type === 'PURCHASE_INVENTORY');
    for (let i = 0; i < purchaseTxs.length; i++) {
      const newRef = String(i + 1);
      const t = purchaseTxs[i];
      console.log(`Renumbering purchase ${t.id}: ${t.referenceNo} -> ${newRef}`);
      await tx
        .update(ledgerTransactions)
        .set({ referenceNo: newRef })
        .where(eq(ledgerTransactions.id, t.id));
    }

    const paymentTxs = allTxs.filter((t) => t.type === 'PAYMENT_RECEIVED');
    for (let i = 0; i < paymentTxs.length; i++) {
      const newRef = String(i + 1);
      const t = paymentTxs[i];
      console.log(`Renumbering payment receipt ${t.id}: ${t.referenceNo} -> ${newRef}`);
      await tx
        .update(ledgerTransactions)
        .set({ referenceNo: newRef })
        .where(eq(ledgerTransactions.id, t.id));
    }
  });

  console.log('--- Migration finished successfully ---');
}

migrateVouchers()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Migration failed:', err);
    process.exit(1);
  });
