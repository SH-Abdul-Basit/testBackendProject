import 'dotenv/config'
import express from 'express'
import bcrypt from 'bcrypt'
import jwt from 'jsonwebtoken'
import cookieParser from 'cookie-parser'
import { error } from 'node:console'
import sanitizeHtml from 'sanitize-html'
import Database from 'better-sqlite3'
import { readSync } from 'node:fs'
import markdownit from 'markdown-it'


// Setting up the sqlite database
const database = new Database('./app_data.db')

database.pragma('foreign_keys = ON')

database.exec(`
    CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY,
        username STRING NOT NULL UNIQUE,
        password STRING NOT NULL 
    );

    CREATE TABLE IF NOT EXISTS posts (
        id INTEGER PRIMARY KEY,
        title STRING NOT NULL,
        content STRING NOT NULL,
        created_on STRING NOT NULL,
        user_id INTEGER,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
`)
// Finished setting up the sqlite database

// Inititalizing Markdown Object
const md = markdownit()

// Initalizing Express app
const app = express()

app.set('view engine', 'ejs')

app.use(cookieParser())
app.use(express.static("public"))
app.use(express.urlencoded({ extended: true }))

const port = process.env.PORT || 3000

// Middleware that runs when any api endpoint is hit
app.use((req, res, next) => {
    res.locals.errors = []
    res.locals.user = false
    req.user = false

    const token = req.cookies.loginCookie;

    try {
        req.user = jwt.verify(token, process.env.JWT_SECRET_KEY)
        res.locals.user = res.user
    } catch (err) {
        console.log(err)
    }
    
    next()
})


app.get('/', (req, res) => {
    if (req.user) {
        const postsStatement = database.prepare('SELECT * FROM posts WHERE user_id = ?')
        const posts = postsStatement.all(req.user.user.id)
        console.log(posts)
        return res.render('dashboard', { posts })
    }

    res.render('landing')
})

app.get('/login', (req, res) => {
    if (req.user) {
         return res.redirect("/")
    }

    res.render('login')
})

app.get('/logout', (req, res) => {
    res.clearCookie('loginCookie')
    res.redirect('/')
})





// CRUD post
// Create Read Update Delete

const isLoggedIn = (req, res, next) => {
    // console.log(req.user)
    if (req.user) {
        return next()
    }

    res.redirect('/')
}

const validatePost = (req) => {
    const errors = []

    if (typeof req.body.title !== 'string') req.body.title = ''
    if (typeof req.body.content !== 'string') req.body.content = ''

    req.body.title = req.body.title.trim()
    req.body.content = req.body.content.trim()

    if (req.body.title.length <= 0) errors.push('Title must be provided')
    if (req.body.content.length <= 0) errors.push('Content must be provided')

    if (errors.length) return errors
    // console.log(req.body)
    // req.body.title = `<h1><b>${req.body.title}</b></h1>`
    req.body.content = md.render(req.body.content)

    req.body.title = sanitizeHtml(req.body.title, {
        allowedTags: [],
        allowedAttributes: {}
    })

    req.body.content = sanitizeHtml(req.body.content, {
        allowedTags: ['b', 'i', 'u', 'strong', 'em', 'p', 'br', 'h1', 'h2', 'ul', 'ol', 'li'],
        allowedAttributes: {}
    })

    return { title : req.body.title, content: req.body.content }
}

app.get('/create-post', isLoggedIn, (req, res) => {
    // res.send('Create a new post')
    res.render('createPost')
})



app.get('/posts/:id', isLoggedIn, (req, res) => {
    const id = req.params.id

    // console.log('ID: ', id)
    const post = database.prepare('SELECT posts.id, posts.title, posts.content, posts.created_on, posts.user_id, users.username FROM posts JOIN users ON users.id = posts.user_id WHERE posts.id = ?').get(id)

    // console.log('Post: ', post)

    res.render('viewPost', { post })
})

//posts/edit-post/2

app.get('/posts/edit-post/:id', isLoggedIn, (req, res) => {
    const id = req.params.id

    const post = database.prepare('SELECT posts.id, posts.title, posts.content, posts.created_on, posts.user_id, users.username FROM posts JOIN users ON users.id = posts.user_id WHERE posts.id = ?').get(id)

    res.render('editPost', { post })
})

app.post('/posts/edit-post/:id', isLoggedIn, (req, res) => {
    const id = req.params.id;
    
    const valid = validatePost(req)
    if (valid.length) {
        const post = database.prepare('SELECT posts.id, posts.title, posts.content, posts.created_on, posts.user_id, users.username FROM posts JOIN users ON users.id = posts.user_id WHERE posts.id = ?').get(id)

        return res.render('editPost', { errors: valid, post })
    }
    const { title, content } = valid

    // console.log('ID .>', id)
    const newPostStatement = database.prepare('UPDATE posts SET title = ?, content = ? WHERE id = ?')
    newPostStatement.run(title, content, id)
    res.redirect(`/posts/${id}`)
})

app.post('/submit-post', isLoggedIn, (req, res) => {
    const valid = validatePost(req)
    if (valid.length) {
        return res.render('createPost', { errors: valid})
    }

    const { title, content } = valid
    console.log(title, content)

    const token = req.cookies.loginCookie;

    try {
        const varifiedToken = jwt.verify(token, process.env.JWT_SECRET_KEY)

        console.log('This is decoded cookie', varifiedToken)


        // Always use parameterized query to prevent sql injections
        const date = new Date()
        const post = database.prepare('INSERT INTO posts (title, content, created_on, user_id) VALUES (?, ?, ?, ?) RETURNING *').get(title, content, date.toLocaleDateString('en-US'), varifiedToken.user.id)

        res.redirect(`/posts/${post.id}`)
    } catch (err) {
        console.log(err)
    }
})

app.post('/posts/delete-post/:id', (req, res) => {
    const deleteStatement = database    .prepare('DELETE FROM posts WHERE id = ?');
    deleteStatement.run(req.params.id)
    console.log('Deleted Successfully')
    res.redirect('/')
})
// Finished Post CRUD Operations





// Registering of new user or login of existing user
app.post('/register', (req, res) => {
    const errors = [];
    let { username, password } = req.body

    username = username.trim()
    password = password.trim()

    const saltRounds = Number(process.env.BCRYPT_SALT)

    if (username == "") errors.push("Username is mandatory")
    if (username && username.length < 6) errors.push("Username should me bigger")
    if (username && username.length > 15) errors.push("Username is too long")

    if (!password) errors.push("Password is mandatory")
    if (password && password.length < 12) errors.push("Password should be atleast 8 characters long")
    if (password && !/[A-Z]/.test(password)) errors.push("Password should contain atleast 1 uppercase letter")
    if (password && !/\d/.test(password)) errors.push("Password should contain atleast 1 number letter")
    
    if (errors.length > 0) {
        return res.render('login', { errors })
    }

    // Adding to the database

    // hashing is asynchronous
    bcrypt.hash(password, saltRounds, async (err, hash) => {
        const user = database.prepare('SELECT * FROM users WHERE username = ?').get(username);

        if (user) {
            if (await bcrypt.compare(password, user.password)) {
                // const query = database.prepare('SELECT * FROM users WHERE username = ?');
               // const user = query.get(username)
                console.log("USER -> ", user)
                const token = jwt.sign({ user }, process.env.JWT_SECRET_KEY);

                res.cookie('loginCookie', token, {
                    maxAge: 1000 * 60 * 60,
                    httpOnly: true
                })

                return res.redirect('/')
            } else {
                errors.push('User Already Exists')
                return res.render('login', { errors })
            }
        }  else {
            const user = database.prepare('INSERT INTO users (username, password) VALUES (?, ?) RETURNING *').get(username, hash)
            // The username is unique
            //const record = insert.run(username, hash)
            console.log('after inserting user', user)

            const token = jwt.sign({ user }, process.env.JWT_SECRET_KEY);
            
            res.cookie('loginCookie', token, {
                maxAge: 1000 * 60 * 60,
                httpOnly: true
            })

            res.redirect('/')
        }
    })
})

app.listen(port, () => console.log("Server is running " + port))