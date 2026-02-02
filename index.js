import express from "express";
import axios from "axios";
import pg from "pg";

const app = express();
const pool = new pg.Pool({
    user: "postgres",
    host: "localhost",
    database: "book-notes",
    password: "7117",
    port: 5432
});

const PORT = 3000;

app.listen(PORT, () => {
    console.log(`Listening on port ${PORT}!`);
});