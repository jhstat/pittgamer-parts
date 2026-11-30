-- Pittgamer Parts: table definitions. Needs MySQL 8.0.16 or newer, which enforces CHECK.
DROP TABLE IF EXISTS TransactionProducts, Transactions, Products, Administrators, Salespersons, Store, Region, CustomerBusiness, CustomerBuisness, CustomerHome, Customers, Accounts;

CREATE TABLE Accounts (
    userID INT PRIMARY KEY AUTO_INCREMENT,
    username VARCHAR(50) NOT NULL UNIQUE,
    password VARCHAR(255) NOT NULL,
    userType VARCHAR(15) NOT NULL CHECK (userType IN ('customer', 'salesperson','administrator'))
);

CREATE TABLE Customers (
    customerID INT PRIMARY KEY AUTO_INCREMENT,
    userID INT NOT NULL UNIQUE,
    name VARCHAR(100),
    street VARCHAR(100),
    city VARCHAR(50),
    state VARCHAR(2),
    zipcode CHAR(5),
    kind VARCHAR(10) NOT NULL CHECK (kind IN ('home','business')),
    CONSTRAINT customerID FOREIGN KEY (userID)
        REFERENCES Accounts (userID)
);

CREATE TABLE CustomerHome (
    customerID INT PRIMARY KEY,
    maritalStatus VARCHAR(10),
    gender CHAR,
    age INT,
    income DECIMAL (15, 2),
    CONSTRAINT homeID FOREIGN KEY (customerID)
        REFERENCES Customers (customerID)
);

CREATE TABLE CustomerBusiness (
    customerID INT PRIMARY KEY,
    businessCategory VARCHAR(50),
    companyGrossIncome DECIMAL (15, 2),
    CONSTRAINT businessID FOREIGN KEY (customerID)
        REFERENCES Customers (customerID)
);

CREATE TABLE Region (
    regionID INT PRIMARY KEY AUTO_INCREMENT,
    regionName VARCHAR(20) NOT NULL,
    regionManager VARCHAR(20) NOT NULL
);

CREATE TABLE Store (
    storeID INT PRIMARY KEY AUTO_INCREMENT,
    street VARCHAR(100) NOT NULL,
    city VARCHAR(50) NOT NULL,
    state VARCHAR(2) NOT NULL,
    zipcode CHAR(5) NOT NULL,
    manager VARCHAR(100),
    numberOfSalesPersons INT,
    region INT NOT NULL,
    CONSTRAINT region FOREIGN KEY (region)
        REFERENCES Region (regionID)
);

CREATE TABLE Salespersons (
    salespersonID INT PRIMARY KEY AUTO_INCREMENT,
    userID INT NOT NULL UNIQUE,
    name VARCHAR(100) NOT NULL,
    address VARCHAR(40),
    email VARCHAR(30) NOT NULL,
    jobTitle VARCHAR(30) NOT NULL,
    storeAssigned INT NOT NULL,
    salary DECIMAL (10, 2) NOT NULL,
    CONSTRAINT salesID FOREIGN KEY (userID)
        REFERENCES Accounts (userID),
    CONSTRAINT storeAssigned FOREIGN KEY (storeAssigned)
        REFERENCES Store (storeID)
);

CREATE TABLE Administrators (
    adminID INT PRIMARY KEY AUTO_INCREMENT,
    userID INT NOT NULL UNIQUE,
    name VARCHAR(100),
    CONSTRAINT adminID FOREIGN KEY (userID)
        REFERENCES Accounts (userID)
);

CREATE TABLE Products (
    productID INT PRIMARY KEY AUTO_INCREMENT,
    name VARCHAR(255) NOT NULL,
    inventoryAmount INT NOT NULL DEFAULT 0 CHECK (inventoryAmount >=0),
    cost DECIMAL (10, 2) NOT NULL,
    price DECIMAL (10, 2) NOT NULL,
    productType VARCHAR(20) NOT NULL CHECK (productType IN('CPU', 'Motherboard', 'Memory', 'Storage', 'Graphics card', 'Power supply', 'Case', 'Cooling', 'Peripherals'))
);

CREATE TABLE Transactions (
    orderNumber INT PRIMARY KEY AUTO_INCREMENT,
    date DATETIME NOT NULL,
    salespersonID INT NOT NULL,
    customerID INT NOT NULL,
    CONSTRAINT TransSalsID FOREIGN KEY (salespersonID)
        REFERENCES Salespersons (salespersonID),
    CONSTRAINT TransCustID FOREIGN KEY (customerID)
        REFERENCES Customers (customerID)
);

CREATE TABLE TransactionProducts (
    productID INT NOT NULL,
    orderNumber INT NOT NULL,
    quantity INT NOT NULL CHECK (quantity > 0),
    priceAtSale DECIMAL (10, 2) NOT NULL,
    costAtSale DECIMAL (10, 2) NOT NULL,
    PRIMARY KEY (productID , orderNumber),
    CONSTRAINT TPproductID FOREIGN KEY (productID)
        REFERENCES Products (productID),
    CONSTRAINT TPorderNumber FOREIGN KEY (orderNumber)
        REFERENCES Transactions (orderNumber)
);

CREATE INDEX idx_products_type ON Products (productType);
CREATE INDEX idx_products_name ON Products (name);
CREATE INDEX idx_transactions_date ON Transactions (date);