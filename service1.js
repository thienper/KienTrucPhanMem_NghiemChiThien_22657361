// service1.js
const express = require('express');
const amqp = require('amqplib');
const jwt = require('jsonwebtoken');

const app = express();
app.use(express.json());

const QUEUE_NAME = 'order_queue';

// ===== JWT SECRET & CONFIG =====
const JWT_SECRET = 'your-secret-key-12345'; // Trong thực tế, dùng env variable
const JWT_EXPIRY = '1h';

// Dữ liệu người dùng (giả lập database)
const users = [
    { id: 1, username: 'user1', password: 'password123' },
    { id: 2, username: 'user2', password: 'password456' }
];

// ===== MIDDLEWARE =====
// Xác thực JWT Token
const authenticateToken = (req, res, next) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1]; // Bearer TOKEN

    if (!token) {
        return res.status(401).json({ error: 'Access token required' });
    }

    jwt.verify(token, JWT_SECRET, (err, user) => {
        if (err) {
            return res.status(403).json({ error: 'Invalid or expired token' });
        }
        req.user = user;
        next();
    });
};

// ===== ROUTES =====
// 1. POST /login - Đăng nhập và tạo JWT Token
app.post('/login', (req, res) => {
    const { username, password } = req.body;

    if (!username || !password) {
        return res.status(400).json({ error: 'Username and password are required' });
    }

    // Kiểm tra username và password
    const user = users.find(u => u.username === username && u.password === password);

    if (!user) {
        return res.status(401).json({ error: 'Invalid username or password' });
    }

    // Tạo JWT Token
    const token = jwt.sign(
        { id: user.id, username: user.username },
        JWT_SECRET,
        { expiresIn: JWT_EXPIRY }
    );

    res.json({
        message: 'Login successful',
        token: token,
        expiresIn: JWT_EXPIRY
    });
});

// 2. POST /send - Gửi event (cần xác thực JWT)
app.post('/send', authenticateToken, async (req, res) => {
    const message = req.body;

    if (!message || Object.keys(message).length === 0) {
        return res.status(400).json({ error: 'Message data is required' });
    }

    // Thêm thông tin người gửi
    const eventData = {
        ...message,
        sentBy: req.user.username,
        timestamp: new Date().toISOString()
    };

    await sendEvent(eventData);
    res.status(200).json({
        status: "Event Sent!",
        data: eventData
    });
});

// 3. GET /verify - Kiểm tra token hợp lệ
app.get('/verify', authenticateToken, (req, res) => {
    res.json({
        message: 'Token is valid',
        user: req.user
    });
});

// ===== HELPER FUNCTION =====
async function sendEvent(data) {
    try {
        // 1. Kết nối tới RabbitMQ (localhost:5672)
        const connection = await amqp.connect('amqp://localhost');
        const channel = await connection.createChannel();

        // 2. Khởi tạo Queue
        await channel.assertQueue(QUEUE_NAME, { durable: false });

        // 3. Gửi tin nhắn vào Queue
        channel.sendToQueue(QUEUE_NAME, Buffer.from(JSON.stringify(data)));
        console.log(" [x] Service 1 sent:", data);

        setTimeout(() => {
            connection.close();
        }, 500);
    } catch (error) {
        console.error("Error in Service 1:", error);
    }
}

app.listen(3001, () => {
    console.log("\n========================================");
    console.log("✓ Service 1 is running on port 3001");
    console.log("========================================\n");
    console.log('Available endpoints:');
    console.log(`  POST   /login      - Login (get JWT token)`);
    console.log(`  POST   /send       - Send event (requires JWT)`);
    console.log(`  GET    /verify     - Verify token\n`);
});