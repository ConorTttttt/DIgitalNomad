import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Trip } from '../types/nomad';
import { parseBankCsv, toExpenses } from './bankImport';

const trip = {
  id: 't',
  name: 'Trip',
  stays: [
    { id: 'a', arrivalDate: '2027-06-01', departureDate: '2027-06-10' },
    { id: 'b', arrivalDate: '2027-06-10', departureDate: '2027-06-20' },
  ],
  expenses: [{ id: 'e', stayId: 'a', category: 'Food', description: 'Lunch', amount: 200, currency: 'THB', date: '2027-06-03' }],
} as unknown as Trip;

test('Monzo: UK dates, local currency, quoted names, transfers and one duplicate per expense', () => {
  const { bank, transactions, outsideTrip, unsupported } = parseBankCsv(
    [
      'Transaction ID,Date,Time,Type,Name,Emoji,Category,Amount,Currency,Local amount,Local currency',
      '1,03/06/2027,12:00,Card payment,"Som Tam, ""Best""",,Eating out,-4.50,GBP,-200.00,THB',
      '2,03/06/2027,13:00,Card payment,Som Tam again,,Eating out,-4.50,GBP,-200.00,THB',
      '3,04/06/2027,12:00,Pot transfer,Savings,,General,-50,GBP,-50,GBP',
      '4,05/06/2027,12:00,Card payment,Refund,,General,10,GBP,10,GBP',
      '5,03/07/2027,12:00,Card payment,Later,,General,-9,GBP,-9,GBP',
      '6,12/06/2027,12:00,Card payment,Istanbul Hotel,,Holidays,"-1,200.50",GBP,-50000,TRY',
    ].join('\r\n'),
    trip
  );
  assert.equal(bank, 'Monzo');
  assert.deepEqual(
    transactions.map((t) => [t.date, t.description, t.amount, t.currency, t.category, t.duplicate]),
    [
      ['2027-06-03', 'Som Tam, "Best"', 200, 'THB', 'Food & Dining', true],
      ['2027-06-03', 'Som Tam again', 200, 'THB', 'Food & Dining', false],
      ['2027-06-12', 'Istanbul Hotel', 1200.5, 'GBP', 'Accommodation', false],
    ]
  );
  assert.equal(outsideTrip, 1);
  assert.deepEqual(unsupported, []);
  assert.deepEqual(toExpenses(transactions, trip).map((e) => e.stayId), ['a', 'a', 'b']);
});

test('Revolut: only completed spending, with its fee, and unsupported currencies named', () => {
  const result = parseBankCsv(
    [
      'Type,Product,Started Date,Completed Date,Description,Amount,Fee,Currency,State,Balance',
      'CARD_PAYMENT,Current,2027-06-05 10:00:00,2027-06-06 10:00:00,Grab,-100,1.5,THB,COMPLETED,1',
      'CARD_PAYMENT,Current,2027-06-05 10:00:00,,Pending,-10,0,THB,PENDING,1',
      'TRANSFER,Current,2027-06-05 10:00:00,2027-06-05 10:00:00,To Sam,-10,0,GBP,COMPLETED,1',
      'CARD_PAYMENT,Current,2027-06-05 10:00:00,2027-06-05 10:00:00,Kebab,-10,0,TRY,COMPLETED,1',
    ].join('\n'),
    trip
  );
  assert.deepEqual(result.transactions.map((t) => [t.date, t.amount, t.category]), [['2027-06-05', 101.5, 'Flights / Transport']]);
  assert.deepEqual(result.unsupported, ['TRY']);
});

test('Wise is read, and other files are refused', () => {
  const result = parseBankCsv(
    'TransferWise ID,Date,Amount,Currency,Description,Merchant\nC1,05-06-2027,-20,EUR,Card transaction,Gym One\nB1,05-06-2027,-20,EUR,Converted 20 EUR to 17 GBP,',
    trip
  );
  assert.deepEqual(result.transactions.map((t) => [t.date, t.description, t.category]), [['2027-06-05', 'Gym One', 'Gym']]);
  assert.throws(() => parseBankCsv('a,b\n1,2', trip), /not a CSV statement/);
});
