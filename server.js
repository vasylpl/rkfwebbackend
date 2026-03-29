const express = require('express');
const cors = require('cors');
const { Pool } = require('pg');
const nodemailer = require('nodemailer');
const jwt = require('jsonwebtoken');

const app = express();
app.use(cors());
app.use(express.json());

// --- 1. PŘIPOJENÍ K DATABÁZI (OPRAVENO NA .COM) ---
const pool = new Pool({
    connectionString: 'postgresql://postgres.fdywfvbywftkdlwfpfgo:v8N!pQ2$mZ9xL@aws-1-eu-west-1.pooler.supabase.com:6543/postgres'
});

// --- 2. E-MAILOVÝ SERVIS ---
const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
        user: 'farnost.prestice@bip.cz', 
        pass: 'ZDE_BUDE_HESLO_OD_ADMINA' 
    }
});

// --- 3. LOGIN ---
app.post('/login', async (req, res) => {
    const { email, password } = req.body;
    if (email === 'admin@rkfprestice.cz' && password === 'admin123') {
        const token = jwt.sign({ role: 'admin' }, 'tajny_klic_prestice');
        res.json({ token });
    } else {
        res.status(401).json({ error: 'Chybné údaje' });
    }
});

// --- 4. NASTAVENÍ VZHLEDU ---
app.get('/settings', async (req, res) => {
    try {
        const result = await pool.query('SELECT * FROM settings LIMIT 1');
        if (result.rows.length === 0) {
            return res.json({ 
                title: 'Římskokatolická farnost Přeštice', 
                background_color: '#F5F2EB' 
            });
        }
        res.json(result.rows[0]);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/settings', async (req, res) => {
    try {
        const { title, backgroundColor } = req.body;
        await pool.query(
            'UPDATE settings SET title = $1, background_color = $2 WHERE id = 1', 
            [title, backgroundColor]
        );
        res.json({ message: 'Uloženo' });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Chyba databáze' });
    }
});

// --- 5. AKCE ---
app.get('/events', async (req, res) => {
    try {
        const result = await pool.query('SELECT * FROM events ORDER BY id DESC');
        res.json(result.rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/events', async (req, res) => {
    try {
        const { time, name, is_reservable } = req.body;
        await pool.query('INSERT INTO events (time, name, is_reservable) VALUES ($1, $2, $3)', [time, name, is_reservable || false]);
        res.json({ message: 'Akce přidána' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// --- 6. GALERIE ---
app.get('/gallery', async (req, res) => {
    try {
        const result = await pool.query('SELECT * FROM gallery ORDER BY id DESC');
        res.json(result.rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/gallery', async (req, res) => {
    try {
        const { url, desc } = req.body;
        await pool.query('INSERT INTO gallery (url, "desc") VALUES ($1, $2)', [url, desc]);
        res.json({ message: 'Fotka přidána' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// --- 7. REZERVACE ---
app.get('/reservations', async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT r.*, e.name as event_name 
            FROM reservations r 
            LEFT JOIN events e ON r.event_id = e.id 
            ORDER BY r.id DESC
        `);
        res.json(result.rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/reservations', async (req, res) => {
    try {
        const { event_id, group_name, people_count, email } = req.body;
        
        if (people_count > 30) {
            return res.status(400).json({ error: 'Maximální kapacita je 30 osob.' });
        }

        await pool.query(
            'INSERT INTO reservations (event_id, group_name, people_count, email, status) VALUES ($1, $2, $3, $4, $5)',
            [event_id, group_name, people_count, email, 'Čeká na schválení']
        );

        try {
            await transporter.sendMail({
                from: '"Farnost Přeštice" <farnost.prestice@bip.cz>',
                to: email,
                subject: 'Přijetí žádosti o rezervaci',
                text: `Dobrý den,\n\nvaše žádost o rezervaci na jméno "${group_name}" byla přijata a čeká na schválení administrátorem.\n\nS pozdravem,\nŘKF Přeštice`
            });
        } catch (e) { console.log("E-mail klientovi neodešel."); }

        res.json({ message: 'Rezervace uložena' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.put('/reservations/:id/approve', async (req, res) => {
    try {
        const { id } = req.params;
        const result = await pool.query('UPDATE reservations SET status = $1 WHERE id = $2 RETURNING email, group_name', ['Schváleno', id]);

        if (result.rows.length > 0) {
            try {
                await transporter.sendMail({
                    from: '"Farnost Přeštice" <farnost.prestice@bip.cz>',
                    to: result.rows[0].email,
                    subject: 'Rezervace schválena',
                    text: `Dobrý den,\n\nvaše rezervace pro "${result.rows[0].group_name}" byla schválena. Těšíme se na vaši návštěvu.\n\no. Mgr. Matej Ján Marek Buk`
                });
            } catch (e) { console.log("E-mail o schválení neodešel."); }
        }

        res.json({ message: 'Schváleno' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.listen(5000, () => {
    console.log('SERVER BĚŽÍ NA PORTU 5000');
});