import express from "express";
import axios from "axios";
import pg from "pg";
import fs from "fs";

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
b.release AS release, b.pages AS pages, b.cover AS cover, r.score AS score, 
r.comment AS comment, a.name || ' ' || a.last_name AS author 
FROM book b
JOIN author a ON a.id = b.author_id
JOIN rating r ON r.book_id = b.id;`;

const GET_NOTES_QUERY = 
`SELECT * FROM note
WHERE book_id = $1;`;

const PATCH_BOOK_COVER = 
`UPDATE book
SET cover = $1
WHERE isbn = $2;`;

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
        /*Pagination could be done better. It's currently querying everything from the table
        every time you switch pages (pagination is done at the front-end level).
        However, it'd be way better if pagination was done from the DB Query (and even better
        if I implemented caching).*/ 
        const result = await pool.query(GET_BOOKS_QUERY);
        bookList = result.rows;
        if (bookList.length > 0) {
            try {
                bookList.forEach(async (book) => {
                    if (!book.cover) {
                        book.cover = await getCover(book.isbn);
                    }
                });
            } catch(error) {
                currentError = 
                `Unable to load books covers! detail: 
                ${error}`;
            }
        } 
        res.render("index.ejs", {bookList: bookList, paging: currentPaging});
    } catch(error) {
        if (!currentError) {
            currentError = 
            `Unable to load books! detail: 
            ${error}`;
        }
        res.render("error.ejs", {error: currentError});
    }
});

app.get("/notes/:id", async (req, res) => {
    try {
        const result = await pool.query(GET_NOTES_QUERY, [req.params.id]);
        res.render("notes.ejs", {notes: result.rows});
    } catch (error) {
        if (!currentError) {
            currentError = 
            `Unable to load note! detail: 
            ${error}`;
        }
        res.render("error.ejs", {error: currentError});
    }
});

async function getCover(isbn) {
    try {
        const result = await axios.get(`https://covers.openlibrary.org/b/isbn/${isbn}-M.jpg`, {
            responseType: 'arraybuffer'
        });
        let fileName = `${isbn}.jpg`;
        let filePath = `public/images/${fileName}`;
        fs.writeFileSync(filePath, Buffer.from(result.data));
        try {
            await pool.query(PATCH_BOOK_COVER, [fileName, isbn]);
            return fileName;
        } catch (error) {
            console.log(`Unable to write book cover ${fileName} to BD` )            
        }
    } catch (error) {
        console.log(`Unable to get cover for book ${isbn}` )
    }
}

app.listen(PORT, () => {
    console.log(`Listening on port ${PORT}!`);
});