import express from "express";
import axios from "axios";
import pg from "pg";

const app = express();
const pool = new pg.Pool({
    user: "postgres",
    host: "localhost",
    database: "book_notes",
    password: "7117",
    port: 5432
});

const PORT = 3000;

const GET_BOOKS_QUERY = 
`SELECT b.id AS id, b.isbn AS isbn, b.title AS title, 
b.release AS release, b.pages AS pages, r.score AS score, 
r.comment AS comment, a.name || ' ' || a.last_name AS author 
FROM book b
JOIN author a ON a.id = b.author_id
JOIN rating r ON r.book_id = b.id;`;

const POST_AUTHOR_QUERY =
`INSERT INTO author (name, last_name)
VALUES ($1, $2);`;

const POST_BOOK_QUERY = 
`INSERT INTO book (isbn, title, release, pages, author_id)
VALUES ($1, $2, $3, $4, $5);`;

const POST_RATING_QUERY = 
`INSERT INTO rating
VALUES ($1, $2, $3);`;

var bookList = [];
var currentPaging = 0;
var currentError = "";

app.use(express.static("public"));

app.get("/{:paging}", async (req, res) => {
    currentPaging = req.params.paging ?? 0;
    try {
        const result = await pool.query(GET_BOOKS_QUERY);
        bookList = result.rows;
        res.render("index.ejs", {bookList: bookList, paging: currentPaging});
    } catch(error) {
        currentError = 
        `Unable to load books! detail: 
        ${error}`;
        res.render("error.ejs", {error: currentError});
    }
});

app.listen(PORT, () => {
    console.log(`Listening on port ${PORT}!`);
});