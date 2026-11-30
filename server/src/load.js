// Builds the project database from nothing: creates it if it does not exist, runs
// db/schema.sql (which drops and re-creates the 11 tables), then loads the sample data.
// The sample data includes the staff accounts, which have no sign-up page.
import fs from 'node:fs';
import mysql from 'mysql2/promise';
import { dbSettings } from './db.js';
import { buildSampleData } from './seed.js';
import { hashPassword } from './auth.js';

const SCHEMA = new URL('../../db/schema.sql', import.meta.url);

// One entry per table, in an order that satisfies the foreign keys:
// [table, its array in the sample data, columns].
const TABLES = [
  ['Accounts', 'accounts', ['userID', 'username', 'password', 'userType']],
  ['Customers', 'customers', ['customerID', 'userID', 'name', 'street', 'city', 'state', 'zipcode', 'kind']],
  ['CustomerHome', 'customerHome', ['customerID', 'maritalStatus', 'gender', 'age', 'income']],
  ['CustomerBusiness', 'customerBusiness', ['customerID', 'businessCategory', 'companyGrossIncome']],
  ['Region', 'region', ['regionID', 'regionName', 'regionManager']],
  ['Store', 'store', ['storeID', 'street', 'city', 'state', 'zipcode', 'manager', 'numberOfSalesPersons', 'region']],
  ['Salespersons', 'salespersons', ['salespersonID', 'userID', 'name', 'address', 'email', 'jobTitle', 'storeAssigned', 'salary']],
  ['Administrators', 'administrators', ['adminID', 'userID', 'name']],
  ['Products', 'products', ['productID', 'name', 'inventoryAmount', 'cost', 'price', 'productType']],
  ['Transactions', 'transactions', ['orderNumber', 'date', 'salespersonID', 'customerID']],
  ['TransactionProducts', 'transactionProducts', ['productID', 'orderNumber', 'quantity', 'priceAtSale', 'costAtSale']],
];

export async function rebuildDatabase(overrides = {}, data = buildSampleData(hashPassword)) {
  const { database, ...server } = dbSettings(overrides);
  const db = await mysql.createConnection({ ...server, multipleStatements: true });
  try {
    await db.query('CREATE DATABASE IF NOT EXISTS ??', [database]);
    await db.query('USE ??', [database]);
    await db.query(fs.readFileSync(SCHEMA, 'utf8'));

    const counts = {};
    await db.query('START TRANSACTION');
    for (const [table, key, columns] of TABLES) {
      // Dates are stored as text in the sample data; the driver needs them as dates.
      const rows = data[key].map((row) => columns.map((column) => (column === 'date' ? new Date(row[column]) : row[column])));
      if (rows.length) await db.query('INSERT INTO ?? (??) VALUES ?', [table, columns, rows]);
      counts[table] = rows.length;
    }
    await db.query('COMMIT');
    return { database, counts };
  } finally {
    await db.end();
  }
}
