import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import multer from "multer";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import fs from "fs";

const JWT_SECRET = "voteboard-super-secret-key-123";
const PORT = 3000;

// Data Storage (In-memory for simplicity in this environment, but structured)
interface User {
  id: string;
  username: string;
  email: string;
  passwordHash: string;
  role: "admin" | "voter";
  hasVoted: string[]; // List of candidate IDs
  createdAt: string;
}

interface Candidate {
  id: string;
  name: string;
  party: string;
  position: string;
  age: number | null;
  bio: string;
  photo: string | null;
  voteCount: number;
}

interface VoteRecord {
  id: string;
  voterId: string;
  voterName: string;
  candidateId: string;
  candidateName: string;
  party: string;
  position: string;
  timestamp: string;
}

// Position Limits
const POSITION_LIMITS: Record<string, number> = {
  "President": 1,
  "Vice President": 1,
  "Auditor": 1,
  "Secretary": 1,
  "Sgt Arms": 2,
  "Representative": 2
};

// Initial Data
let users: User[] = [
  {
    id: "admin-1",
    username: "admin",
    email: "aimsest2022@gmail.com",
    passwordHash: bcrypt.hashSync("AimsAdmin2022", 10),
    role: "admin",
    hasVoted: [],
    createdAt: new Date().toISOString(),
  },
];

// Voter Seeder
let seededCredentials: { username: string, password: string }[] = [];

function seedVoters(count: number) {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  seededCredentials = [];
  
  for (let i = 1; i <= count; i++) {
    const username = `AIMS_STUDENT_${i.toString().padStart(3, "0")}`;
    const password = Array.from({ length: 8 }, () => chars.charAt(Math.floor(Math.random() * chars.length))).join("");
    
    users.push({
      id: `voter-${i}`,
      username,
      email: `${username.toLowerCase()}@aims.edu`,
      passwordHash: bcrypt.hashSync(password, 10),
      role: "voter",
      hasVoted: [],
      createdAt: new Date().toISOString(),
    });

    seededCredentials.push({ username, password });
  }
}

let candidates: Candidate[] = [
  {
    id: "1",
    name: "Natalie Dian B. Buan",
    party: "UNITY",
    position: "President",
    age: 19,
    bio: "Experienced leader advocating for national unity and economic growth.",
    photo: null,
    voteCount: 0,
  },
  {
    id: "2",
    name: "Fatima Pili",
    party: "PROGRESSIVE",
    position: "President",
    age: 21,
    bio: "A champion for environmental sustainability and digital transformation.",
    photo: null,
    voteCount: 0,
  },
  {
    id: "3",
    name: "Lyra Castillo",
    party: "UNITY",
    position: "Vice President",
    age: 24,
    bio: "Dedicated public servant focusing on education reform.",
    photo: null,
    voteCount: 0,
  },
  {
    id: "4",
    name: "Michael Hernandez",
    party: "PROGRESSIVE",
    position: "Sgt Arms",
    age: 20,
    bio: "Promoting security and discipline within the organization.",
    photo: null,
    voteCount: 0,
  },
  {
    id: "5",
    name: "Juls Jacinto",
    party: "UNITY",
    position: "Representative",
    age: 22,
    bio: "Voice for the community and social justice.",
    photo: null,
    voteCount: 0,
  },
];

let voteRecords: VoteRecord[] = [];
let settings = { locked: false };

// Ensure uploads directory exists
const uploadsDir = path.join(process.cwd(), "public", "uploads");
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

// Multer Storage Configuration
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadsDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
    cb(null, uniqueSuffix + path.extname(file.originalname));
  },
});
const upload = multer({ 
  storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB limit
});

// Data Persistence Helpers
const DATA_FILE = path.join(process.cwd(), "data.json");

function saveData() {
  const data = {
    users,
    candidates,
    voteRecords,
    settings,
    seededCredentials,
  };
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
}

function loadData() {
  if (fs.existsSync(DATA_FILE)) {
    try {
      const raw = fs.readFileSync(DATA_FILE, "utf-8");
      const data = JSON.parse(raw);
      users = data.users || [];
      candidates = data.candidates || [];
      voteRecords = data.voteRecords || [];
      settings = data.settings || { locked: false };
      seededCredentials = data.seededCredentials || [];
      return true;
    } catch (err) {
      console.error("Error loading data:", err);
    }
  }
  return false;
}

async function startServer() {
  // Load existing data or seed if new
  const hasData = loadData();
  
  if (!hasData) {
    console.log("No existing data found. Seeding initial voters...");
    seedVoters(150);
    saveData();
  } else {
    console.log("Existing data loaded from storage.");
  }

  const app = express();
  app.use(express.json());

  // Auth Middleware
  const authenticate = (req: any, res: any, next: any) => {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith("Bearer ")) {
      return res.status(401).json({ error: "Access denied. No token provided." });
    }
    const token = authHeader.split(" ")[1];
    try {
      const decoded = jwt.verify(token, JWT_SECRET) as any;
      req.user = users.find((u) => u.id === decoded.id);
      if (!req.user) throw new Error();
      next();
    } catch (err) {
      res.status(401).json({ error: "Invalid token." });
    }
  };

  const adminOnly = (req: any, res: any, next: any) => {
    if (req.user?.role !== "admin") {
      return res.status(403).json({ error: "Access denied. Admins only." });
    }
    next();
  };

  // ── API ROUTES ──

  // AUTH
  app.post("/api/register", (req, res) => {
    res.status(403).json({ error: "Public registration is disabled. Use provided voter accounts." });
  });

  app.post("/api/login", async (req, res) => {
    const { username, password } = req.body;
    const user = users.find((u) => u.username === username);
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      return res.status(400).json({ error: "Invalid username or password." });
    }
    const token = jwt.sign({ id: user.id }, JWT_SECRET, { expiresIn: "7d" });
    const { passwordHash: _, ...userWithoutPass } = user;
    res.json({ token, user: userWithoutPass });
  });

  app.get("/api/me", authenticate, (req: any, res) => {
    const { passwordHash: _, ...userWithoutPass } = req.user;
    res.json(userWithoutPass);
  });

  // CANDIDATES
  app.get("/api/candidates", (req, res) => {
    res.json(candidates);
  });

  app.post("/api/candidates", authenticate, adminOnly, upload.single("photo"), (req: any, res) => {
    const { name, party, position, age, bio } = req.body;
    const photoPath = req.file ? `/uploads/${req.file.filename}` : null;
    const newCandidate: Candidate = {
      id: Date.now().toString(),
      name,
      party,
      position,
      age: age ? parseInt(age) : null,
      bio,
      photo: photoPath,
      voteCount: 0,
    };
    candidates.push(newCandidate);
    saveData();
    res.json(newCandidate);
  });

  app.put("/api/candidates/:id", authenticate, adminOnly, upload.single("photo"), (req: any, res) => {
    const { id } = req.params;
    const candIndex = candidates.findIndex((c) => c.id === id);
    if (candIndex === -1) return res.status(404).json({ error: "Candidate not found" });

    const { name, party, position, age, bio, keepPhoto } = req.body;
    const existingCand = candidates[candIndex];
    
    let photoPath = existingCand.photo;
    if (req.file) {
      photoPath = `/uploads/${req.file.filename}`;
    } else if (keepPhoto !== "true") {
      photoPath = null;
    }

    candidates[candIndex] = {
      ...existingCand,
      name: name || existingCand.name,
      party: party || existingCand.party,
      position: position || existingCand.position,
      age: age ? parseInt(age) : existingCand.age,
      bio: bio || existingCand.bio,
      photo: photoPath,
    };
    saveData();
    res.json(candidates[candIndex]);
  });

  app.delete("/api/candidates/:id", authenticate, adminOnly, (req, res) => {
    const { id } = req.params;
    candidates = candidates.filter((c) => c.id !== id);
    voteRecords = voteRecords.filter((v) => v.candidateId !== id);
    saveData();
    res.json({ success: true });
  });

  // VOTING
  app.post("/api/vote", authenticate, (req: any, res) => {
    if (settings.locked) return res.status(403).json({ error: "Voting is locked." });
    
    const { candidateId } = req.body;
    const candidate = candidates.find((c) => c.id === candidateId);
    if (!candidate) return res.status(404).json({ error: "Candidate not found" });

    if (req.user.hasVoted.includes(candidateId)) {
      return res.status(400).json({ error: "You have already voted for this candidate." });
    }

    // Check position limits
    const limit = POSITION_LIMITS[candidate.position] || 1; // Default to 1 if unknown position
    const userVotesInThisPosition = voteRecords.filter(v => 
      v.voterId === req.user.id && v.position === candidate.position
    ).length;

    if (userVotesInThisPosition >= limit) {
      return res.status(400).json({ 
        error: `Limit reached for ${candidate.position}. You can only vote for ${limit} candidate(s) in this position.` 
      });
    }

    // Process vote
    candidate.voteCount++;
    req.user.hasVoted.push(candidateId);

    const record: VoteRecord = {
      id: Date.now().toString(),
      voterId: req.user.id,
      voterName: req.user.username,
      candidateId: candidate.id,
      candidateName: candidate.name,
      party: candidate.party,
      position: candidate.position,
      timestamp: new Date().toISOString(),
    };
    voteRecords.push(record);
    saveData();

    res.json({ success: true, hasVoted: req.user.hasVoted });
  });

  app.get("/api/votes", authenticate, adminOnly, (req, res) => {
    res.json(voteRecords);
  });

  app.delete("/api/votes", authenticate, adminOnly, (req, res) => {
    voteRecords = [];
    candidates.forEach(c => c.voteCount = 0);
    users.forEach(u => u.hasVoted = []);
    saveData();
    res.json({ success: true });
  });

  // SETTINGS
  app.get("/api/settings", (req, res) => {
    res.json(settings);
  });

  app.put("/api/settings", authenticate, adminOnly, (req, res) => {
    const { locked } = req.body;
    settings.locked = !!locked;
    saveData();
    res.json(settings);
  });

  // USERS (Admin)
  app.get("/api/users", authenticate, adminOnly, (req, res) => {
    const usersList = users.map(({ passwordHash, ...u }) => ({
      ...u,
      voteCount: u.hasVoted.length
    }));
    res.json(usersList);
  });

  app.delete("/api/users/:id", authenticate, adminOnly, (req: any, res) => {
    const { id } = req.params;
    if (id === req.user.id) return res.status(400).json({ error: "Cannot delete yourself." });
    
    // Cleanup votes from this user
    const userToDel = users.find(u => u.id === id);
    if (userToDel) {
      userToDel.hasVoted.forEach(cid => {
        const c = candidates.find(cand => cand.id === cid);
        if (c) c.voteCount--;
      });
      voteRecords = voteRecords.filter(v => v.voterId !== id);
    }
    
    users = users.filter((u) => u.id !== id);
    saveData();
    res.json({ success: true });
  });

  app.get("/api/admin/voter-credentials", authenticate, adminOnly, (req, res) => {
    res.json(seededCredentials);
  });

  // Serve uploaded files
  app.use("/uploads", express.static(uploadsDir));

  // Vite middleware or static files
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
