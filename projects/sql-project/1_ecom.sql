-- HarryShop is a merchandise store for coders selling hoodies, mugs, stickers, notebooks, and accessories.

-- This project demonstrates:
-- Database design
-- Table relationships
-- Foreign keys
-- Realistic demo data
-- Business-style SQL analysis

CREATE DATABASE karanshop;
USE karanshop;

CREATE TABLE customers(  -- CUSTOMER TABLE FOR DETAILS OF CUSTOMERS
customer_id INT PRIMARY KEY AUTO_INCREMENT,
name VARCHAR(100),
email VARCHAR(100) UNIQUE,
city VARCHAR(50),
signup_date DATE
);

CREATE TABLE products (  -- PRODUCT TABLE FOR PRODUCT DETAILS
    product_id INT PRIMARY KEY AUTO_INCREMENT,
    product_name VARCHAR(100),
    category VARCHAR(50),
    price DECIMAL(10,2),
    stock INT
);

CREATE TABLE orders (
    order_id INT PRIMARY KEY AUTO_INCREMENT,
    customer_id INT,
    order_date DATE,
    order_status VARCHAR(30),
    FOREIGN KEY (customer_id) REFERENCES customers(customer_id)
);

CREATE TABLE order_items (  -- TABLE FOR STORING ORDERS ITEM
    order_item_id INT PRIMARY KEY AUTO_INCREMENT,
    order_id INT,
    product_id INT,
    quantity INT,
    FOREIGN KEY (order_id) REFERENCES orders(order_id),
    FOREIGN KEY (product_id) REFERENCES products(product_id)
);

CREATE TABLE payments (  -- TABLE FOR PAYMENTS
    payment_id INT PRIMARY KEY AUTO_INCREMENT,
    order_id INT,
    payment_mode VARCHAR(30),
    amount DECIMAL(10,2),
    payment_date DATE,
    FOREIGN KEY (order_id) REFERENCES orders(order_id)
);