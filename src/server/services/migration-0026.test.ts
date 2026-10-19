import { expect, it } from 'bun:test';
import { createTestDbAt } from '@/server/test-utils/test-db';

it('moves single-staff assignments to invoice_staff at 100% and keeps payslip history intact', async () => {
  const { db, cleanup, migrateFully } = await createTestDbAt('0025_payroll');
  try {
    await db.$client.batch(
      [
        "INSERT INTO employees (id,firstName,lastName,isActive,createdAt,updatedAt) VALUES (1,'امیر','',1,1,1),(2,'مهر','',1,1,1)",
        "INSERT INTO invoices (id,type,status,totalPrice,paidAmount,costAmount,staffId,createdDate,createdAt,updatedAt) VALUES (1,'service','paid',100,100,40,1,100,1,1),(2,'sell','paid',100,100,40,2,100,1,1),(3,'service','paid',100,100,40,NULL,100,1,1)",
        "INSERT INTO payslips (id,formNumber,employeeId,periodKey,periodStart,periodEnd,baseSalary,commissionTotal,netAmount,status,createdAt,updatedAt) VALUES (1,1,1,'1405-07',1,2,0,6,6,'finalized',1,1)",
        "INSERT INTO payslip_lines (id,payslipId,label,invoiceTypes,rateBp,basisAmount,amount,invoiceCount) VALUES (1,1,'x','[\"service\"]',1000,60,6,1)",
        'INSERT INTO payslip_line_invoices (payslipLineId,invoiceId,profit) VALUES (1,1,60)',
      ],
      'write',
    );
    await migrateFully();

    const links = (
      await db.$client.execute(
        'SELECT invoiceId,employeeId,shareBp FROM invoice_staff ORDER BY invoiceId',
      )
    ).rows;
    expect(links).toHaveLength(2);
    expect(links[0]).toMatchObject({ invoiceId: 1, employeeId: 1, shareBp: 10000 });
    expect(links[1]).toMatchObject({ invoiceId: 2, employeeId: 2, shareBp: 10000 });

    // Frozen payslips keep their amounts and read as a whole-job (100%) share
    const audit = (await db.$client.execute('SELECT profit,shareBp FROM payslip_line_invoices'))
      .rows;
    expect(audit[0]).toMatchObject({ profit: 60, shareBp: 10000 });
    expect((await db.$client.execute('SELECT netAmount FROM payslips')).rows[0]!.netAmount).toBe(6);
  } finally {
    cleanup();
  }
});
