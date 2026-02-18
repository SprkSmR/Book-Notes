import express from "express";
import axios from "axios";
import pg from "pg";
import fs, { stat } from "fs";
import bodyParser from "body-parser";
import { error } from "console";

class appState {
    constructor() {
        if (!appState.instance){
            appState.instance = this;
            this.bookList = [];
            this.currentPaging = 0;
            this.currentError = "";
            this.authCheck = false;
        } 
        return appState.instance
    }
}

const state = new appState();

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

const GET_AUTHORS_QUERY =
`SELECT id, (name || ' ' || last_name) as name FROM author;`;

const PATCH_BOOK_COVER = 
`UPDATE book
SET cover = $1
WHERE isbn = $2;`;

const POST_AUTHOR_QUERY =
`INSERT INTO author (name, last_name)
VALUES ($1, $2)
RETURNING id, (name || ' ' || last_name) as name;`;

const POST_BOOK_QUERY = 
`INSERT INTO book (isbn, title, release, pages, author_id)
VALUES ($1, $2, $3, $4, $5)
RETURNING id;`;

const POST_RATING_QUERY = 
`INSERT INTO rating
VALUES ($1, $2, $3);`;

const POST_NOTE_QUERY = 
`INSERT INTO note (content, book_id)
VALUES ($1, $2);`;

const PATCH_BOOK_QUERY = 
`UPDATE book
SET isbn = $1, title = $2, release = $3, pages = $4, author_id = $5
WHERE id = $6;`;

const PATCH_RATING_QUERY =
`UPDATE rating
SET score = $1, comment = $2
WHERE book_id = $3;`;

const PATCH_NOTE_QUERY = 
`UPDATE note
SET content = $1
WHERE id = $2;`;

const DELETE_BOOK_QUERY = 
`DELETE FROM book
WHERE id = $1;`;

const DELETE_NOTE_QUERY =
`DELETE FROM note
WHERE id = $1;`;

app.use(express.static("public"));
app.use(bodyParser.urlencoded({extended: true}));

app.get("/{:paging}", async (req, res) => {
    state.currentPaging = req.params.paging ?? 0;
    try {
        /*Pagination could be done better. It's currently querying everything from the table
        every time you switch pages (pagination is done at the front-end level).
        However, it'd be way better if pagination was done from the DB Query (and even better
        if I implemented caching).*/ 
        const result = await pool.query(GET_BOOKS_QUERY);
        state.bookList = result.rows;
        if (state.bookList.length > 0) {
            try {
                state.bookList.forEach(async (book) => {
                    if (!book.cover) {
                        book.cover = await getCover(book.isbn);
                    }
                });
            } catch(error) {
                state.currentError = 
                `Unable to load books covers! detail: 
                ${error}`;
            }
        } 

        res.render("index.ejs", {bookList: state.bookList, paging: state.currentPaging, auth: state.authCheck});
    } catch(error) {
        if (!state.currentError) {
            state.currentError = 
            `Unable to load books! detail: 
            ${error}`;
        }
        res.render("error.ejs", {error: state.currentError, auth: state.authCheck});
    }
});

app.get("/notes/:id", async (req, res) => {
    try {
        const result = await pool.query(GET_NOTES_QUERY, [req.params.id]);
        res.render("notes.ejs", {notes: result.rows, auth: state.authCheck});
    } catch (error) {
        if (!state.currentError) {
            state.currentError = 
            `Unable to load note! detail: 
            ${error}`;
        }
        res.render("error.ejs", {error: state.currentError, auth: state.authCheck});
    }
});

app.get("/create-book/new", async (req, res) => {
    try {
        const result = await pool.query(GET_AUTHORS_QUERY);
        res.render("create-book.ejs", {authors: result.rows, auth: state.authCheck});
    } catch (error) {
        if (!state.currentError) {
            state.currentError = 
            `Unable to load available authors! detail: 
            ${error}`;
        }
        res.render("error.ejs", {error: state.currentError, auth: state.authCheck});
    }
});

app.post("/book", async (req, res) => {
    const bookData = req.body;
    try {
        const result = await pool.query(POST_BOOK_QUERY, [bookData.bookIsbn, bookData.bookTitle, bookData.bookDate, bookData.bookPages, bookData.bookAuthor]);
        if (result.rows.length > 0) {
            try {
                await pool.query(POST_RATING_QUERY, [bookData.bookRating, bookData.postOpinion, result.rows[0].id]);
                res.redirect(`/${state.currentPaging}`);
            } catch (error) {
                state.currentError = 
                `Unable to submit comments! detail: 
                ${error}`;
            }
        } else {
            throw "Unable to load book to post comment!";
        }
    } catch (error) {
        if (!state.currentError) {
            state.currentError = 
            `Unable to post book! detail: 
            ${error}`;
        }
        res.render("error.ejs", {error: state.currentError, auth: state.authCheck});
    }
});

app.post("/author", async (req, res) => {
    const authorData = req.body;
    try {
        const result = await pool.query(POST_AUTHOR_QUERY, [authorData.authorName, authorData.authorLastName]);
        res.send({type: "success", data: result.rows[0]});
    } catch (error) {
        if (!state.currentError) {
            state.currentError = 
            `Unable to create author! detail: 
            ${error}`;
        }
        res.send({type: "error", error: state.currentError});
    }
});

app.post("/admin", (req, res) => {
    state.authCheck = !state.authCheck;
    res.redirect(`/${state.currentPaging}`);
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