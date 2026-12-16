import Link from 'next/link';
import { redirect } from 'next/navigation';
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Feather,
  Plus,
  ReceiptText,
  Wallet,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { CashChart } from '@/components/tepokmania/cash-chart';
import { PageHeading } from '@/components/tepokmania/sections';
import { dateKey, money } from '@/lib/format';
import { getCashFlow, getDashboard } from '@/lib/services/reads';
import { cn } from '@/lib/utils';

export const dynamic = 'force-dynamic';

const actions = [
  { href: '/patungan', short: 'Mabar', icon: Feather },
  { href: '/deposit', short: 'Deposit', icon: Plus },
  { href: '/pengeluaran', short: 'Beli kok', icon: ReceiptText },
  { href: '/tunggakan', short: 'Tagihan', icon: CircleAlert },
];

const cashLabels = {
  DEPOSIT: 'Top-up',
  CASH_MABAR: 'Pembayaran mabar',
  SHUTTLECOCK: 'Pembelian kok',
  OPERASIONAL: 'Operasional',
  OTHER: 'Pengeluaran lainnya',
};
const cashDateLabel = new Intl.DateTimeFormat('id-ID', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

function cashFlowHref(page: number) {
  return page === 1 ? '/#arus-kas' : `/?halaman=${page}#arus-kas`;
}

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ halaman?: string | string[] }>;
}) {
  const rawPage = (await searchParams).halaman ?? '1';
  if (typeof rawPage !== 'string' || !/^[1-9][0-9]{0,5}$/.test(rawPage))
    redirect(cashFlowHref(1));

  const page = Number(rawPage);
  const [values, cashFlow] = await Promise.all([
    getDashboard(),
    getCashFlow(page),
  ]);
  if (page > 1 && cashFlow.rows.length === 0) redirect(cashFlowHref(1));

  const metrics = [
    {
      label: 'Total pemasukan',
      amount: values.inflow,
      caption: 'Deposit dan pembayaran mabar',
      icon: ArrowDownLeft,
    },
    {
      label: 'Total pengeluaran',
      amount: values.outflow,
      caption: 'Kok dan biaya operasional',
      icon: ArrowUpRight,
    },
    {
      label: 'Total tunggakan',
      amount: values.arrearsTotal,
      caption: `${values.arrearsCount} pemain memiliki tunggakan`,
      icon: CircleAlert,
      arrears: true,
    },
  ];

  return (
    <>
      <PageHeading
        title='Kas Tepokmania'
        description='Pantau kas, saldo pemain, dan aktivitas mabar klub.'
        action={
          <Button asChild className='hidden h-11 sm:inline-flex'>
            <Link href='/patungan' prefetch={false}>
              <Plus /> Catat mabar
            </Link>
          </Button>
        }
      />
      <section
        aria-label='Ringkasan kas sepanjang waktu'
        className='relative isolate overflow-hidden rounded-xl bg-primary text-white shadow-sm'
      >
        <div aria-hidden='true' className='court opacity-55 sm:opacity-100'>
          <div className='court-ball' />
        </div>
        <div className='relative px-5 py-6 sm:px-8 sm:py-7'>
          <p className='flex items-center gap-2 text-xs font-semibold tracking-[0.16em] text-[#ccded3] uppercase'>
            <Wallet size={15} /> Saldo kas klub
          </p>
          <p className='money my-1.5 font-heading text-[clamp(1.85rem,6vw,3.1rem)] leading-tight font-extrabold'>
            {money(values.balance)}
          </p>
          <p className='text-xs text-[#ccded3]'>Sepanjang waktu</p>
          <div className='mt-4 grid grid-cols-2 gap-3 border-t border-white/20 pt-3 sm:hidden'>
            <div>
              <p className='text-xs text-[#ccded3]'>Pemasukan</p>
              <p className='money font-bold text-accent'>
                {money(values.inflow)}
              </p>
            </div>
            <div>
              <p className='text-xs text-[#ccded3]'>Pengeluaran</p>
              <p className='money font-bold'>{money(values.outflow)}</p>
            </div>
          </div>
        </div>
      </section>

      <section aria-label='Akses cepat seluler' className='mt-5 sm:hidden'>
        <h2 className='mb-2 text-base font-extrabold text-primary'>
          Akses cepat
        </h2>
        <div className='grid grid-cols-4 gap-2'>
          {actions.map(({ href, short, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              prefetch={false}
              className='flex min-w-0 flex-col items-center gap-2 rounded-xl border bg-card px-1 py-3 text-center text-[0.68rem] leading-tight font-semibold text-primary hover:bg-muted'
            >
              <span className='rounded-lg bg-secondary p-2'>
                <Icon size={17} aria-hidden />
              </span>
              {short}
            </Link>
          ))}
        </div>
      </section>

      <section
        aria-label='Rincian sepanjang waktu'
        className='mt-4 grid gap-3 sm:grid-cols-3'
      >
        {metrics.map(({ label, amount, caption, icon: Icon, arrears }) => (
          <Card
            key={label}
            className={cn(
              'gap-0 py-0 shadow-none',
              !arrears && 'hidden sm:flex',
            )}
          >
            <CardContent className='p-4'>
              <p className='flex items-center gap-2 text-xs font-medium text-muted-foreground'>
                <Icon size={16} aria-hidden /> {label}
              </p>
              <p
                className={cn(
                  'money mt-2 font-heading text-xl font-extrabold sm:text-[1.28rem]',
                  arrears && amount > 0n ? 'text-destructive' : 'text-primary',
                )}
              >
                {money(amount)}
              </p>
              <div className='flex flex-wrap items-center justify-between gap-x-2'>
                <p className='mt-1 text-xs text-muted-foreground'>{caption}</p>
                {arrears && (
                  <Link
                    href='/tunggakan'
                    prefetch={false}
                    className='flex min-h-11 items-center gap-1 rounded-sm text-xs font-semibold text-primary sm:hidden'
                  >
                    Lihat semua <ArrowRight size={13} />
                  </Link>
                )}
              </div>
            </CardContent>
          </Card>
        ))}
      </section>

      <div className='mt-4 grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]'>
        <Card className='min-w-0 gap-0 py-0 shadow-none'>
          <CardContent className='p-4 sm:p-5'>
            <h2 className='font-heading text-base font-extrabold text-primary'>
              Arus kas bulanan
            </h2>
            <p className='mt-0.5 text-xs text-muted-foreground'>
              Enam bulan terakhir · {values.months.at(0)?.label} –{' '}
              {values.months.at(-1)?.label}
            </p>
            <CashChart months={values.months} />
          </CardContent>
        </Card>
        <CashFlowCard page={page} cashFlow={cashFlow} />
      </div>
    </>
  );
}

function CashFlowCard({
  page,
  cashFlow,
}: {
  page: number;
  cashFlow: Awaited<ReturnType<typeof getCashFlow>>;
}) {
  return (
    <Card
      id='arus-kas'
      role='region'
      aria-labelledby='arus-kas-title'
      className='min-w-0 scroll-mt-4 gap-0 py-0 shadow-none'
    >
      <CardContent className='min-w-0 p-4 sm:p-5'>
        <h2
          id='arus-kas-title'
          className='font-heading text-base font-extrabold text-primary'
        >
          Arus kas
        </h2>
        {cashFlow.rows.length === 0 ? (
          <p className='mt-3 text-sm text-muted-foreground'>
            Belum ada transaksi kas
          </p>
        ) : (
          <>
            <Table
              aria-label='Transaksi kas'
              className='mt-2 table-fixed border-b'
            >
              <TableHeader>
                <TableRow>
                  <TableHead
                    scope='col'
                    className='w-[5.25rem] pl-0 text-xs text-muted-foreground'
                  >
                    Tanggal
                  </TableHead>
                  <TableHead
                    scope='col'
                    className='px-0 text-xs text-muted-foreground'
                  >
                    Keterangan
                  </TableHead>
                  <TableHead
                    scope='col'
                    className='w-[7.25rem] pr-0 text-right text-xs text-muted-foreground'
                  >
                    Nominal
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {cashFlow.rows.map(
                  ({
                    id,
                    transactionDate,
                    type,
                    category,
                    amount,
                    deposit,
                  }) => (
                    <TableRow key={id}>
                      <TableCell className='whitespace-normal pl-0 text-xs text-muted-foreground tabular-nums'>
                        <time dateTime={dateKey(transactionDate)}>
                          {cashDateLabel.format(transactionDate)}
                        </time>
                      </TableCell>
                      <TableCell className='wrap-anywhere px-0 py-3 whitespace-normal'>
                        {cashLabels[category]}
                        {deposit && ` · ${deposit.player.name}`}
                      </TableCell>
                      <TableCell
                        className={cn(
                          'money pr-0 text-right text-xs font-semibold whitespace-normal sm:text-sm',
                          type === 'OUT' ? 'text-destructive' : 'text-primary',
                        )}
                      >
                        {type === 'OUT' ? money(-amount) : `+${money(amount)}`}
                      </TableCell>
                    </TableRow>
                  ),
                )}
              </TableBody>
            </Table>
            <nav
              aria-label='Halaman arus kas'
              className='mt-3 flex items-center justify-between gap-2'
            >
              <CashFlowArrow page={page - 1} previous disabled={page === 1} />
              <span className='text-xs font-medium text-muted-foreground'>
                Halaman {page}
              </span>
              <CashFlowArrow page={page + 1} disabled={!cashFlow.more} />
            </nav>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function CashFlowArrow({
  page,
  previous = false,
  disabled,
}: {
  page: number;
  previous?: boolean;
  disabled: boolean;
}) {
  const Icon = previous ? ChevronLeft : ChevronRight;
  const label = previous ? 'Halaman sebelumnya' : 'Halaman berikutnya';

  return disabled ? (
    <Button
      type='button'
      variant='outline'
      size='icon'
      className='size-11'
      aria-label={label}
      disabled
    >
      <Icon aria-hidden />
    </Button>
  ) : (
    <Button variant='outline' size='icon' className='size-11' asChild>
      <Link href={cashFlowHref(page)} prefetch={false} aria-label={label}>
        <Icon aria-hidden />
      </Link>
    </Button>
  );
}
