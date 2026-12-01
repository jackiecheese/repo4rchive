import { useState, useEffect, useRef, createContext, useContext, useCallback } from "react";
import "@/App.css";
import { BrowserRouter, Routes, Route, Navigate, useNavigate, useLocation, Link } from "react-router-dom";
import axios from "axios";
import { Toaster, toast } from "sonner";
import { DEMO_USER, demoPreviewAdapter } from "./demoPreview";
import { getCapsuleFileError, MAX_CAPSULE_UPLOAD_BYTES } from "./capsuleValidation";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { 
  BookOpen, 
  Users, 
  Image, 
  FileText, 
  Plus, 
  LogOut, 
  Upload, 
  X,
  ChevronLeft,
  Clipboard,
  MessageSquare,
  Flag,
  AlertTriangle,
  Quote,
  Mic,
  MicOff,
  Play,
  Square,
  Music,
  Instagram,
  Twitter,
  Linkedin,
  ExternalLink,
  User,
  Heart,
  Download
} from "lucide-react";

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const DEMO_MODE = process.env.REACT_APP_DEMO_MODE === "true";
const API = `${BACKEND_URL || ""}/api`;

if (DEMO_MODE) {
  axios.defaults.adapter = demoPreviewAdapter;
}

// Auth Context
const AuthContext = createContext(null);

export const useAuth = () => useContext(AuthContext);

// API helper with credentials
const api = axios.create({
  baseURL: API,
  ...(DEMO_MODE ? { adapter: demoPreviewAdapter } : {}),
});

if (!DEMO_MODE) {
  api.interceptors.request.use((config) => {
    const currentToken = sessionStorage.getItem("token");
    if (currentToken) config.headers.Authorization = `Bearer ${currentToken}`;
    return config;
  });
  api.interceptors.response.use((response) => response, async (error) => {
    const original = error.config;
    const refreshToken = sessionStorage.getItem("refresh_token");
    if (error.response?.status === 401 && original && !original._retried && refreshToken && !original.url?.includes("/auth/refresh")) {
      original._retried = true;
      try {
        const refreshed = await axios.post(`${API}/auth/refresh`, { refresh_token: refreshToken });
        sessionStorage.setItem("token", refreshed.data.token);
        if (refreshed.data.refresh_token) sessionStorage.setItem("refresh_token", refreshed.data.refresh_token);
        original.headers.Authorization = `Bearer ${refreshed.data.token}`;
        return api(original);
      } catch (refreshError) {
        sessionStorage.removeItem("token");
        sessionStorage.removeItem("refresh_token");
        return Promise.reject(refreshError);
      }
    }
    return Promise.reject(error);
  });
}

// ================== AUTH PROVIDER ==================
function AuthProvider({ children }) {
  const [user, setUser] = useState(DEMO_MODE ? DEMO_USER : null);
  const [loading, setLoading] = useState(!DEMO_MODE);
  const [token, setToken] = useState(DEMO_MODE ? "guest-preview" : sessionStorage.getItem("token"));

  const checkAuth = useCallback(async () => {
    if (DEMO_MODE) {
      setUser(DEMO_USER);
      setToken("guest-preview");
      setLoading(false);
      return;
    }
    // Email verification and password recovery links carry a temporary token hash.
    if (window.location.hash?.includes("access_token=")) {
      setLoading(false);
      return;
    }

    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }

    try {
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      const response = await api.get("/auth/me", { headers });
      setUser(response.data);
    } catch {
      setUser(null);
      setToken(null);
      sessionStorage.removeItem("token");
      sessionStorage.removeItem("refresh_token");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    // Clear tokens left by older builds that persisted credentials indefinitely.
    localStorage.removeItem("token");
  }, []);

  useEffect(() => {
    checkAuth();
  }, [checkAuth]);

  const login = (userData, authToken, refreshToken) => {
    setUser(userData);
    setToken(authToken);
    sessionStorage.setItem("token", authToken);
    if (refreshToken) sessionStorage.setItem("refresh_token", refreshToken);
  };

  const logout = async () => {
    try {
      await api.post("/auth/logout", {}, { headers: { Authorization: `Bearer ${token}` } });
    } catch {
      // ignore
    }
    setUser(null);
    setToken(null);
    sessionStorage.removeItem("token");
    sessionStorage.removeItem("refresh_token");
  };

  return (
    <AuthContext.Provider value={{ user, token, loading, login, logout, checkAuth }}>
      {children}
    </AuthContext.Provider>
  );
}

function AuthVerificationPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { login } = useAuth();
  const processed = useRef(false);
  const [message, setMessage] = useState("Verifying your email…");

  useEffect(() => {
    if (processed.current) return;
    processed.current = true;
    const hash = new URLSearchParams(location.hash.slice(1));
    const token = hash.get("access_token");
    const refreshToken = hash.get("refresh_token");
    if (!token) {
      setMessage(hash.get("error_description") || "This verification link is invalid or expired.");
      return;
    }
    api.get("/auth/me", { headers: { Authorization: `Bearer ${token}` } })
      .then((response) => {
        login(response.data, token, refreshToken);
        toast.success("Email verified. Welcome!");
        navigate("/dashboard", { replace: true });
      })
      .catch((error) => setMessage(error.response?.data?.detail || "Could not verify this email."));
  }, [location.hash, login, navigate]);

  return <div className="min-h-screen flex items-center justify-center bg-[var(--paper)]"><p className="font-terminal">{message}</p></div>;
}

function PasswordResetPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { logout } = useAuth();
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const token = new URLSearchParams(location.hash.slice(1)).get("access_token");

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (password !== confirmation) {
      toast.error("Passwords do not match");
      return;
    }
    setIsSaving(true);
    try {
      await api.post("/auth/password-reset/complete", { token, password });
      await logout();
      toast.success("Password updated. Sign in with your new password.");
      navigate("/auth", { replace: true });
    } catch (error) {
      toast.error(error.response?.data?.detail || "Could not reset password");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-white flex items-center justify-center p-4">
      <form onSubmit={handleSubmit} className="terminal-card w-full max-w-md space-y-4">
        <h1 className="text-2xl text-center">[ CHOOSE A NEW PASSWORD ]</h1>
        {!token && <p className="text-red-700 font-terminal">This reset link is missing its token.</p>}
        <Label className="font-terminal">NEW PASSWORD (12+ CHARACTERS):</Label>
        <Input type="password" value={password} onChange={(event) => setPassword(event.target.value)} minLength={12} maxLength={128} required className="guestbook-input" />
        <Label className="font-terminal">CONFIRM PASSWORD:</Label>
        <Input type="password" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} minLength={12} maxLength={128} required className="guestbook-input" />
        <button type="submit" disabled={!token || isSaving} className="btn-retro w-full">{isSaving ? "SAVING..." : "UPDATE PASSWORD"}</button>
      </form>
    </div>
  );
}

// ================== LANDING PAGE ==================
function Landing() {
  const navigate = useNavigate();
  const { user } = useAuth();

  useEffect(() => {
    if (user) {
      navigate("/dashboard");
    }
  }, [user, navigate]);

  return (
    <div className="min-h-screen bg-[var(--paper)] paper-overlay">
      {/* Hero Section */}
      <div className="max-w-4xl mx-auto px-4 py-16">
        <div className="hero-notebook p-8 md:p-12 mb-12">
          <h1 className="font-typewriter text-4xl sm:text-5xl lg:text-6xl text-center mb-6">
            Digital Yearbook
          </h1>
          <p className="font-body text-center text-lg text-[var(--faded)] mb-8">
            A time capsule for your class memories.<br />
            Post-its. Photos. Notes that last forever.
          </p>
          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <button
              data-testid="get-started-btn"
              onClick={() => navigate(DEMO_MODE ? "/dashboard" : "/auth")}
              className="btn-retro text-lg px-8 py-3"
            >
              {DEMO_MODE ? "ENTER GUEST PREVIEW" : "GET STARTED"}
            </button>
          </div>
        </div>

        {/* Features */}
        <div className="grid md:grid-cols-3 gap-6">
          <div className="postit postit-yellow rotate-slight-1 text-center">
            <div className="thumbtack"></div>
            <BookOpen className="w-12 h-12 mx-auto mb-3 text-[var(--ink)]" />
            <h3 className="font-typewriter text-xl mb-2">Class Pages</h3>
            <p className="font-body text-sm text-[var(--faded)]">
              Create or join your class with a simple code
            </p>
          </div>
          <div className="postit postit-pink rotate-slight-2 text-center">
            <div className="thumbtack"></div>
            <Image className="w-12 h-12 mx-auto mb-3 text-[var(--ink)]" />
            <h3 className="font-typewriter text-xl mb-2">Time Capsule</h3>
            <p className="font-body text-sm text-[var(--faded)]">
              Upload photos & documents as memories
            </p>
          </div>
          <div className="postit postit-blue rotate-slight-3 text-center">
            <div className="thumbtack"></div>
            <MessageSquare className="w-12 h-12 mx-auto mb-3 text-[var(--ink)]" />
            <h3 className="font-typewriter text-xl mb-2">Bulletin Boards</h3>
            <p className="font-body text-sm text-[var(--faded)]">
              Leave notes on friends' boards
            </p>
          </div>
        </div>

        {/* Footer */}
        <div className="text-center mt-16 font-terminal text-[var(--faded)]">
          <p>~ LIKE PASSING NOTES IN CLASS, BUT FOREVER ~</p>
        </div>
      </div>
    </div>
  );
}

// ================== AUTH PAGE ==================
function AuthPage() {
  const [mode, setMode] = useState("login");
  const isLogin = mode === "login";
  const isForgotPassword = mode === "forgot";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [needsVerification, setNeedsVerification] = useState(false);
  const navigate = useNavigate();
  const { login, user } = useAuth();

  useEffect(() => {
    if (user) {
      navigate("/dashboard");
    }
  }, [user, navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsLoading(true);

    try {
      if (isForgotPassword) {
        await api.post("/auth/password-reset/request", { email });
        toast.success("If an account exists, reset instructions are on the way.");
        setMode("login");
      } else if (isLogin) {
        const response = await api.post("/auth/login", { email, password });
        setNeedsVerification(false);
        login(response.data.user, response.data.token, response.data.refresh_token);
        toast.success("Welcome back!");
        navigate("/dashboard");
      } else {
        await api.post("/auth/register", { email, password, name });
        toast.success("Account created. Check your email to verify it before signing in.");
        setMode("login");
        setPassword("");
      }
    } catch (error) {
      if (isLogin && error.response?.status === 403) setNeedsVerification(true);
      toast.error(error.response?.data?.detail || "Authentication failed");
    } finally {
      setIsLoading(false);
    }
  };

  const resendVerification = async () => {
    try {
      await api.post("/auth/resend-verification", { email });
      toast.success("If your account needs verification, an email is on the way.");
    } catch (error) {
      toast.error(error.response?.data?.detail || "Could not resend verification email");
    }
  };

  return (
    <div className="min-h-screen bg-white flex items-center justify-center p-4 relative overflow-hidden">
      {/* Floating Graduation Caps */}
      <div className="floating-caps">
        <div className="grad-cap">🎓</div>
        <div className="grad-cap">🎓</div>
        <div className="grad-cap">🎓</div>
        <div className="grad-cap">🎓</div>
        <div className="grad-cap">🎓</div>
        <div className="grad-cap">🎓</div>
        <div className="grad-cap">🎓</div>
        <div className="grad-cap">🎓</div>
        <div className="grad-cap">🎓</div>
        <div className="grad-cap">🎓</div>
      </div>

      <div className="w-full max-w-md relative z-10">
        <Link to="/" className="flex items-center gap-2 font-terminal text-[var(--faded)] mb-6 hover:text-[var(--ink)]">
          <ChevronLeft className="w-4 h-4" /> BACK
        </Link>

        <div className="terminal-card">
          <h1 className="text-2xl text-center mb-6">
            {isForgotPassword ? "[ RESET PASSWORD ]" : isLogin ? "[ LOGIN ]" : "[ REGISTER ]"}
          </h1>

          <form onSubmit={handleSubmit} className="space-y-4">
            {!isLogin && !isForgotPassword && (
              <div>
                <Label className="font-terminal text-[var(--terminal-green)]">NAME:</Label>
                <Input
                  data-testid="auth-name-input"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="guestbook-input mt-1"
                  required
                />
              </div>
            )}
            <div>
              <Label className="font-terminal text-[var(--terminal-green)]">EMAIL:</Label>
              <Input
                data-testid="auth-email-input"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="guestbook-input mt-1"
                required
              />
            </div>
            {!isForgotPassword && <div>
              <Label className="font-terminal text-[var(--terminal-green)]">PASSWORD:</Label>
              <Input
                data-testid="auth-password-input"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="guestbook-input mt-1"
                minLength={isLogin ? undefined : 12}
                maxLength={128}
                required
              />
              {!isLogin && <p className="font-terminal text-xs mt-1 text-[var(--faded)]">Use at least 12 characters.</p>}
            </div>}

            <button
              data-testid="auth-submit-btn"
              type="submit"
              disabled={isLoading}
              className="btn-retro w-full mt-4"
            >
              {isLoading ? "PROCESSING..." : isForgotPassword ? "SEND RESET LINK" : isLogin ? "LOGIN" : "REGISTER"}
            </button>
          </form>

          {isLogin && <div className="mt-3 text-center">
            <button type="button" onClick={() => setMode("forgot")} className="text-[var(--terminal-green)] underline font-terminal">
              FORGOT PASSWORD?
            </button>
          </div>}
          {needsVerification && <div className="mt-3 text-center">
            <button type="button" onClick={resendVerification} className="text-[var(--terminal-green)] underline font-terminal">
              RESEND VERIFICATION EMAIL
            </button>
          </div>}

          <div className="mt-6 text-center">
            <button
              data-testid="auth-toggle-btn"
              onClick={() => setMode(isForgotPassword ? "login" : isLogin ? "register" : "login")}
              className="text-[var(--terminal-green)] underline font-terminal"
            >
              {isForgotPassword ? "BACK TO LOGIN" : isLogin ? "NEED AN ACCOUNT? REGISTER" : "HAVE AN ACCOUNT? LOGIN"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ================== DASHBOARD ==================
function Dashboard() {
  const { user, token, logout } = useAuth();
  const navigate = useNavigate();
  const [classes, setClasses] = useState([]);
  const [showCreateClass, setShowCreateClass] = useState(false);
  const [showJoinClass, setShowJoinClass] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  const fetchClasses = useCallback(async () => {
    try {
      const response = await api.get("/classes", {
        headers: { Authorization: `Bearer ${token}` }
      });
      setClasses(response.data);
    } catch (error) {
      toast.error("Failed to load classes");
    } finally {
      setIsLoading(false);
    }
  }, [token]);

  useEffect(() => {
    if (!user) {
      navigate("/auth");
      return;
    }
    fetchClasses();
  }, [user, navigate, fetchClasses]);

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--paper)]">
        <div className="loading-retro"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--paper)] paper-overlay">
      {/* Header */}
      <header className="sticky-header px-4 py-3">
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          <Link to="/dashboard" className="font-typewriter text-xl">Digital Yearbook</Link>
          <div className="flex items-center gap-4">
            <Link 
              to={`/board/${user?.user_id}`}
              data-testid="my-board-link"
              className="nav-link hidden sm:block"
            >
              MY BOARD
            </Link>
            <Link
              to={`/profile/${user?.user_id}`}
              aria-label={`Open ${user?.name || "your"} profile`}
              title="View and edit your profile"
              className="font-terminal text-sm text-[var(--faded)] hover:text-[var(--ink)] transition-colors"
            >
              {user?.name}
            </Link>
            {!DEMO_MODE && (
              <button
                data-testid="logout-btn"
                onClick={logout}
                className="btn-retro p-2"
                title="Logout"
              >
                <LogOut className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-6xl mx-auto px-4 py-8">
        <div className="flex items-center justify-between mb-8">
          <h1 className="font-typewriter text-3xl">My Classes</h1>
          {!DEMO_MODE && <div className="flex gap-2">
            <button
              data-testid="join-class-btn"
              onClick={() => setShowJoinClass(true)}
              className="btn-retro flex items-center gap-2"
            >
              <Users className="w-4 h-4" /> JOIN
            </button>
            <button
              data-testid="create-class-btn"
              onClick={() => setShowCreateClass(true)}
              className="btn-retro flex items-center gap-2"
            >
              <Plus className="w-4 h-4" /> CREATE
            </button>
          </div>}
        </div>

        {classes.length === 0 ? (
          <div className="empty-state">
            <BookOpen className="w-16 h-16 mx-auto mb-4 text-[var(--faded)]" />
            <h2 className="font-typewriter text-xl mb-2">No Classes Yet</h2>
            <p className="font-body text-[var(--faded)] mb-4">
              Create a new class or join an existing one with a code
            </p>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {classes.map((cls, i) => (
              <Link
                key={cls.class_id}
                to={`/class/${cls.class_id}`}
                data-testid={`class-card-${cls.class_id}`}
                className={`postit postit-${["yellow", "pink", "blue", "green"][i % 4]} rotate-slight-${(i % 5) + 1} block`}
              >
                <div className="thumbtack"></div>
                <h3 className="font-typewriter text-xl mb-2">{cls.name}</h3>
                <div className="year-badge mb-2">{cls.graduation_year}</div>
                <p className="font-body text-sm text-[var(--faded)]">{cls.school_name}</p>
                <div className="mt-4 flex items-center gap-2 text-sm">
                  <Users className="w-4 h-4" />
                  <span>{cls.member_count} members</span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </main>

      {/* Create Class Modal */}
      <CreateClassModal 
        open={showCreateClass} 
        onClose={() => setShowCreateClass(false)} 
        onCreated={(newClass) => {
          setClasses([...classes, newClass]);
          setShowCreateClass(false);
        }}
      />

      {/* Join Class Modal */}
      <JoinClassModal 
        open={showJoinClass} 
        onClose={() => setShowJoinClass(false)} 
        onJoined={(joinedClass) => {
          setClasses([...classes, joinedClass]);
          setShowJoinClass(false);
        }}
      />
    </div>
  );
}

// ================== CREATE CLASS MODAL ==================
function CreateClassModal({ open, onClose, onCreated }) {
  const { token } = useAuth();
  const [name, setName] = useState("");
  const [graduationYear, setGraduationYear] = useState(new Date().getFullYear());
  const [schoolName, setSchoolName] = useState("");
  const [description, setDescription] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsLoading(true);

    try {
      const response = await api.post("/classes", {
        name,
        graduation_year: parseInt(graduationYear),
        school_name: schoolName,
        description
      }, {
        headers: { Authorization: `Bearer ${token}` }
      });
      toast.success("Class created!");
      onCreated(response.data);
      setName("");
      setSchoolName("");
      setDescription("");
    } catch (error) {
      toast.error(error.response?.data?.detail || "Failed to create class");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="bg-[var(--paper)] border-2 border-[var(--ink)] max-w-md">
        <DialogHeader>
          <DialogTitle className="font-typewriter text-2xl">Create a Class</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <Label className="font-terminal">CLASS NAME:</Label>
            <Input
              data-testid="create-class-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="guestbook-input mt-1"
              placeholder="Class of 2024"
              required
            />
          </div>
          <div>
            <Label className="font-terminal">GRADUATION YEAR:</Label>
            <Input
              data-testid="create-class-year"
              type="number"
              value={graduationYear}
              onChange={(e) => setGraduationYear(e.target.value)}
              className="guestbook-input mt-1"
              required
            />
          </div>
          <div>
            <Label className="font-terminal">SCHOOL NAME:</Label>
            <Input
              data-testid="create-class-school"
              value={schoolName}
              onChange={(e) => setSchoolName(e.target.value)}
              className="guestbook-input mt-1"
              placeholder="Lincoln High School"
              required
            />
          </div>
          <div>
            <Label className="font-terminal">DESCRIPTION (OPTIONAL):</Label>
            <Textarea
              data-testid="create-class-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="guestbook-input mt-1"
              placeholder="A few words about your class..."
            />
          </div>
          <button
            data-testid="create-class-submit"
            type="submit"
            disabled={isLoading}
            className="btn-retro w-full"
          >
            {isLoading ? "CREATING..." : "CREATE CLASS"}
          </button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ================== JOIN CLASS MODAL ==================
function JoinClassModal({ open, onClose, onJoined }) {
  const { token } = useAuth();
  const [joinCode, setJoinCode] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsLoading(true);

    try {
      const response = await api.post("/classes/join", {
        join_code: joinCode.toUpperCase()
      }, {
        headers: { Authorization: `Bearer ${token}` }
      });
      toast.success("Joined class!");
      onJoined(response.data);
      setJoinCode("");
    } catch (error) {
      toast.error(error.response?.data?.detail || "Invalid join code");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="bg-[var(--paper)] border-2 border-[var(--ink)] max-w-md">
        <DialogHeader>
          <DialogTitle className="font-typewriter text-2xl">Join a Class</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <Label className="font-terminal">ENTER JOIN CODE:</Label>
            <Input
              data-testid="join-class-code"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              className="guestbook-input mt-1 text-center text-2xl tracking-widest font-terminal"
              placeholder="ABC123"
              maxLength={6}
              required
            />
          </div>
          <p className="font-body text-sm text-[var(--faded)] text-center">
            Ask your classmate for the 6-character code
          </p>
          <button
            data-testid="join-class-submit"
            type="submit"
            disabled={isLoading}
            className="btn-retro w-full"
          >
            {isLoading ? "JOINING..." : "JOIN CLASS"}
          </button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ================== CLASS PAGE ==================
function ClassPage() {
  const { class_id } = useParams();
  const { user, token } = useAuth();
  const navigate = useNavigate();
  const [classData, setClassData] = useState(null);
  const [members, setMembers] = useState([]);
  const [capsuleItems, setCapsuleItems] = useState([]);
  const [seniorQuotes, setSeniorQuotes] = useState([]);
  const [myQuote, setMyQuote] = useState(null);
  const [activeTab, setActiveTab] = useState("capsule");
  const [isLoading, setIsLoading] = useState(true);
  const [showUpload, setShowUpload] = useState(false);
  const [showQuoteModal, setShowQuoteModal] = useState(false);
  const [codeCopied, setCodeCopied] = useState(false);
  const [selectedCapsuleItem, setSelectedCapsuleItem] = useState(null);
  const [selectedCapsuleImageUrl, setSelectedCapsuleImageUrl] = useState(null);
  const [isExporting, setIsExporting] = useState(false);

  const fetchClassData = useCallback(async () => {
    try {
      const [classRes, membersRes, capsuleRes, quotesRes, myQuoteRes] = await Promise.all([
        api.get(`/classes/${class_id}`, { headers: { Authorization: `Bearer ${token}` } }),
        api.get(`/classes/${class_id}/members`, { headers: { Authorization: `Bearer ${token}` } }),
        api.get(`/classes/${class_id}/capsule`, { headers: { Authorization: `Bearer ${token}` } }),
        api.get(`/classes/${class_id}/quotes`, { headers: { Authorization: `Bearer ${token}` } }),
        api.get(`/classes/${class_id}/quotes/mine`, { headers: { Authorization: `Bearer ${token}` } })
      ]);
      setClassData(classRes.data);
      setMembers(membersRes.data);
      setCapsuleItems(capsuleRes.data);
      setSeniorQuotes(quotesRes.data);
      setMyQuote(myQuoteRes.data);
    } catch (error) {
      toast.error("Failed to load class");
      navigate("/dashboard");
    } finally {
      setIsLoading(false);
    }
  }, [class_id, token, navigate]);

  useEffect(() => {
    if (!user) {
      navigate("/auth");
      return;
    }
    fetchClassData();
  }, [user, navigate, fetchClassData]);

  const copyJoinCode = () => {
    navigator.clipboard.writeText(classData.join_code);
    setCodeCopied(true);
    toast.success("Code copied!");
    setTimeout(() => setCodeCopied(false), 2000);
  };

  const exportCapsule = async () => {
    setIsExporting(true);
    try {
      const response = await api.get(`/classes/${class_id}/capsule/export`, {
        headers: { Authorization: `Bearer ${token}` },
        responseType: "blob"
      });
      const url = URL.createObjectURL(response.data);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${(classData?.name || "class").replace(/[^a-z0-9_-]+/gi, "-")}-archive.zip`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      toast.success("Archive downloaded!");
    } catch (error) {
      toast.error(error.response?.data?.detail || "Could not export this archive");
    } finally {
      setIsExporting(false);
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--paper)]">
        <div className="loading-retro"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--paper)] paper-overlay">
      {/* Header */}
      <header className="sticky-header px-4 py-3">
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          <Link to="/dashboard" className="flex items-center gap-2 font-terminal text-[var(--faded)] hover:text-[var(--ink)]">
            <ChevronLeft className="w-4 h-4" /> BACK
          </Link>
          <Link
            to={`/profile/${user?.user_id}`}
            aria-label={`Open ${user?.name || "your"} profile`}
            title="View and edit your profile"
            className="font-terminal text-sm hover:text-[var(--faded)] transition-colors"
          >
            {user?.name}
          </Link>
        </div>
      </header>

      {/* Class Header */}
      <div className="max-w-6xl mx-auto px-4 py-8">
        <div className="hero-notebook p-6 mb-8">
          <h1 className="font-typewriter text-3xl sm:text-4xl text-center mb-2">{classData?.name}</h1>
          <div className="flex items-center justify-center gap-4 mb-4">
            <span className="year-badge">{classData?.graduation_year}</span>
            <span className="font-body text-[var(--faded)]">{classData?.school_name}</span>
          </div>
          {classData?.description && (
            <p className="font-body text-center text-[var(--faded)] max-w-md mx-auto">{classData.description}</p>
          )}
          
          {/* Join Code */}
          <div className="mt-6 text-center">
            <p className="font-terminal text-sm text-[var(--faded)] mb-2">SHARE THIS CODE:</p>
            <button
              data-testid="copy-join-code"
              onClick={copyJoinCode}
              className="code-display flex items-center gap-3 mx-auto hover:opacity-80"
            >
              {classData?.join_code}
              <Clipboard className="w-5 h-5" />
            </button>
            {codeCopied && <span className="font-terminal text-sm text-[var(--terminal-green)]">COPIED!</span>}
          </div>
        </div>

        {/* Tabs */}
        <div className="flex gap-2 mb-6 overflow-x-auto">
          <button
            data-testid="tab-capsule"
            onClick={() => setActiveTab("capsule")}
            className={`nav-link ${activeTab === "capsule" ? "active" : ""}`}
          >
            <Image className="w-4 h-4 inline mr-2" />
            TIME CAPSULE
          </button>
          <button
            data-testid="tab-quotes"
            onClick={() => setActiveTab("quotes")}
            className={`nav-link ${activeTab === "quotes" ? "active" : ""}`}
          >
            <Quote className="w-4 h-4 inline mr-2" />
            SENIOR QUOTES
          </button>
          <button
            data-testid="tab-members"
            onClick={() => setActiveTab("members")}
            className={`nav-link ${activeTab === "members" ? "active" : ""}`}
          >
            <Users className="w-4 h-4 inline mr-2" />
            CLASSMATES ({members.length})
          </button>
        </div>

        {/* Tab Content */}
        {activeTab === "capsule" && (
          <div className="page-enter">
            {!DEMO_MODE && <div className="flex justify-end gap-2 mb-4">
              <button onClick={exportCapsule} disabled={isExporting} className="btn-retro flex items-center gap-2">
                <Download className="w-4 h-4" /> {isExporting ? "PREPARING..." : "EXPORT ARCHIVE"}
              </button>
              <button
                data-testid="upload-capsule-btn"
                onClick={() => setShowUpload(true)}
                className="btn-retro flex items-center gap-2"
              >
                <Upload className="w-4 h-4" /> UPLOAD
              </button>
            </div>}
            
            {capsuleItems.length === 0 ? (
              <div className="empty-state">
                <FileText className="w-16 h-16 mx-auto mb-4 text-[var(--faded)]" />
                <h2 className="font-typewriter text-xl mb-2">Empty Time Capsule</h2>
                <p className="font-body text-[var(--faded)]">
                  Be the first to add memories!
                </p>
              </div>
            ) : (
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {capsuleItems.map((item) => (
                  <CapsuleItemCard 
                    key={item.item_id} 
                    item={item} 
                    token={token}
                    onClick={(clickedItem, imgUrl) => {
                      setSelectedCapsuleItem(clickedItem);
                      setSelectedCapsuleImageUrl(imgUrl);
                    }}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === "quotes" && (
          <div className="page-enter">
            {!DEMO_MODE && <div className="flex justify-end mb-4">
              <button
                data-testid="add-quote-btn"
                onClick={() => setShowQuoteModal(true)}
                className="btn-retro flex items-center gap-2"
              >
                <Quote className="w-4 h-4" /> {myQuote ? "EDIT MY QUOTE" : "ADD MY QUOTE"}
              </button>
            </div>}
            
            {seniorQuotes.length === 0 ? (
              <div className="empty-state">
                <Quote className="w-16 h-16 mx-auto mb-4 text-[var(--faded)]" />
                <h2 className="font-typewriter text-xl mb-2">No Senior Quotes Yet</h2>
                <p className="font-body text-[var(--faded)]">
                  Be the first to add your senior quote!
                </p>
              </div>
            ) : (
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-8">
                {seniorQuotes.map((quote) => (
                  <SeniorQuoteCard key={quote.quote_id} quote={quote} token={token} />
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === "members" && (
          <div className="page-enter grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {members.map((member) => (
              <Link
                key={member.user_id}
                to={`/profile/${member.user_id}`}
                data-testid={`member-${member.user_id}`}
                className="member-card flex items-center gap-4 hover:bg-[var(--postit-yellow)]/20"
              >
                <div className="w-12 h-12 rounded-full bg-[var(--win95-gray)] flex items-center justify-center font-typewriter text-xl">
                  {member.name?.charAt(0).toUpperCase()}
                </div>
                <div>
                  <h3 className="font-typewriter">{member.name}</h3>
                  <p className="font-terminal text-xs text-[var(--faded)]">VIEW PROFILE</p>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>

      {/* Upload Modal */}
      <UploadModal 
        open={showUpload} 
        onClose={() => setShowUpload(false)}
        classId={class_id}
        onUploaded={(item) => {
          setCapsuleItems([item, ...capsuleItems]);
          setShowUpload(false);
        }}
      />

      {/* Senior Quote Modal */}
      <SeniorQuoteModal
        open={showQuoteModal}
        onClose={() => setShowQuoteModal(false)}
        classId={class_id}
        existingQuote={myQuote}
        onSaved={(newQuote) => {
          if (myQuote) {
            setSeniorQuotes(seniorQuotes.map(q => q.quote_id === newQuote.quote_id ? newQuote : q));
          } else {
            setSeniorQuotes([newQuote, ...seniorQuotes]);
          }
          setMyQuote(newQuote);
          setShowQuoteModal(false);
        }}
      />

      {/* Capsule Item Modal */}
      <CapsuleItemModal
        item={selectedCapsuleItem}
        imageUrl={selectedCapsuleImageUrl}
        onClose={() => {
          setSelectedCapsuleItem(null);
          setSelectedCapsuleImageUrl(null);
        }}
        isUploader={selectedCapsuleItem?.uploaded_by === user?.user_id}
        classId={class_id}
        onDelete={(itemId) => setCapsuleItems((items) => items.filter((item) => item.item_id !== itemId))}
        onReport={(itemId) => {
          setCapsuleItems(capsuleItems.filter(i => i.item_id !== itemId));
        }}
      />
    </div>
  );
}

// Need to import useParams
import { useParams } from "react-router-dom";

// ================== CAPSULE ITEM CARD ==================
function CapsuleItemCard({ item, token, onClick }) {
  const [imageUrl, setImageUrl] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  const loadImage = useCallback(async () => {
    try {
      const response = await axios.get(`${API}/files/${item.storage_path}`, {
        headers: { Authorization: `Bearer ${token}` },
        responseType: "blob"
      });
      const url = URL.createObjectURL(response.data);
      setImageUrl(url);
    } catch {
      console.error("Failed to load image");
    } finally {
      setIsLoading(false);
    }
  }, [item.storage_path, token]);

  useEffect(() => {
    if (item.file_type === "photo") {
      loadImage();
    } else {
      setIsLoading(false);
    }
  }, [item.file_type, loadImage]);

  return (
    <div 
      className="capsule-item p-4 cursor-pointer hover:shadow-lg transition-shadow" 
      data-testid={`capsule-item-${item.item_id}`}
      onClick={() => onClick && onClick(item, imageUrl)}
    >
      {item.file_type === "photo" ? (
        <div className="aspect-square bg-[var(--win95-gray)] mb-3 overflow-hidden">
          {isLoading ? (
            <div className="w-full h-full flex items-center justify-center">
              <div className="loading-retro"></div>
            </div>
          ) : imageUrl ? (
            <img src={imageUrl} alt={item.caption || "Memory"} className="w-full h-full object-cover" />
          ) : (
            <div className="w-full h-full flex items-center justify-center">
              <Image className="w-12 h-12 text-[var(--faded)]" />
            </div>
          )}
        </div>
      ) : (
        <div className="aspect-square bg-[var(--win95-gray)] mb-3 flex items-center justify-center">
          <FileText className="w-16 h-16 text-[var(--faded)]" />
        </div>
      )}
      <p className="font-body text-sm truncate">{item.caption || item.original_filename}</p>
      <p className="font-terminal text-xs text-[var(--faded)] mt-1">
        By {item.uploader_name}
      </p>
    </div>
  );
}

// ================== CAPSULE ITEM MODAL ==================
function CapsuleItemModal({ item, imageUrl, onClose, isUploader, onReport, classId, onDelete }) {
  const { token } = useAuth();
  const [reportData, setReportData] = useState(null);
  const [showReportForm, setShowReportForm] = useState(false);
  const [reportReason, setReportReason] = useState("");
  const [isReporting, setIsReporting] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const fetchReportData = useCallback(async () => {
    if (!item) return;
    try {
      const response = await api.get(`/reports/capsule/${item.item_id}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setReportData(response.data);
    } catch {
      // ignore
    }
  }, [item, token]);

  useEffect(() => {
    if (item) fetchReportData();
  }, [item, fetchReportData]);

  const handleReport = async () => {
    setIsReporting(true);
    try {
      const response = await api.post(`/reports/capsule/${item.item_id}`, {
        reason: reportReason
      }, {
        headers: { Authorization: `Bearer ${token}` }
      });
      toast.success(response.data.message);
      if (response.data.removed) {
        onReport && onReport(item.item_id);
        onClose();
      } else {
        fetchReportData();
        setShowReportForm(false);
        setReportReason("");
      }
    } catch (error) {
      toast.error(error.response?.data?.detail || "Failed to report");
    } finally {
      setIsReporting(false);
    }
  };

  const handleDelete = async () => {
    if (!item || !window.confirm("Remove this memory from the class archive?")) return;
    setIsDeleting(true);
    try {
      await api.delete(`/classes/${classId}/capsule/${item.item_id}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      toast.success("Memory removed");
      onDelete?.(item.item_id);
      onClose();
    } catch (error) {
      toast.error(error.response?.data?.detail || "Could not remove this memory");
    } finally {
      setIsDeleting(false);
    }
  };

  if (!item) return null;

  return (
    <Dialog open={!!item} onOpenChange={onClose}>
      <DialogContent className="bg-[var(--paper)] border-2 border-[var(--ink)] max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-typewriter text-xl">{item.caption || item.original_filename}</DialogTitle>
        </DialogHeader>
        
        {item.file_type === "photo" && imageUrl ? (
          <div className="aspect-video bg-[var(--win95-gray)] overflow-hidden mb-4">
            <img src={imageUrl} alt={item.caption || "Memory"} className="w-full h-full object-contain" />
          </div>
        ) : (
          <div className="aspect-video bg-[var(--win95-gray)] flex items-center justify-center mb-4">
            <div className="text-center">
              <FileText className="w-16 h-16 mx-auto text-[var(--faded)]" />
              <p className="font-terminal text-sm mt-2">{item.original_filename}</p>
            </div>
          </div>
        )}

        <div className="flex items-center justify-between">
          <p className="font-terminal text-sm text-[var(--faded)]">
            Uploaded by {item.uploader_name} on {new Date(item.created_at).toLocaleDateString()}
          </p>
        </div>

        {!DEMO_MODE && isUploader && (
          <button onClick={handleDelete} disabled={isDeleting} className="btn-retro mt-3 text-red-700">
            {isDeleting ? "REMOVING..." : "REMOVE MY MEMORY"}
          </button>
        )}

        {!DEMO_MODE && <>
        {/* Report Section */}
        <div className="mt-4 pt-4 border-t border-[var(--ink)]/20">
          {reportData?.report_count > 0 && (
            <p className="font-terminal text-xs text-red-600 mb-2">
              <AlertTriangle className="w-3 h-3 inline mr-1" />
              {reportData.report_count} report{reportData.report_count > 1 ? "s" : ""}
            </p>
          )}
          
          {/* Show reporters to uploader */}
          {isUploader && reportData?.reporters?.length > 0 && (
            <div className="mb-3 p-2 bg-red-50 border border-red-200 rounded text-xs">
              <p className="font-terminal mb-1">REPORTED BY:</p>
              {reportData.reporters.map((r, i) => (
                <p key={i} className="font-body">
                  • {r.name} {r.reason && `- "${r.reason}"`}
                </p>
              ))}
            </div>
          )}

          {!reportData?.user_has_reported && !showReportForm && (
            <button
              data-testid="report-capsule-btn"
              onClick={() => setShowReportForm(true)}
              className="font-terminal text-xs text-[var(--faded)] hover:text-red-600 flex items-center gap-1"
            >
              <Flag className="w-3 h-3" /> REPORT THIS ITEM
            </button>
          )}

          {showReportForm && (
            <div className="mt-2">
              <Input
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                placeholder="Reason (optional)"
                className="guestbook-input text-sm mb-2"
              />
              <div className="flex gap-2">
                <button
                  onClick={handleReport}
                  disabled={isReporting}
                  className="btn-retro text-xs px-3 py-1 bg-red-200"
                >
                  {isReporting ? "..." : "SUBMIT"}
                </button>
                <button
                  onClick={() => setShowReportForm(false)}
                  className="btn-retro text-xs px-3 py-1"
                >
                  CANCEL
                </button>
              </div>
            </div>
          )}

          {reportData?.user_has_reported && (
            <p className="font-terminal text-xs text-[var(--faded)]">
              You have reported this item
            </p>
          )}
        </div>
        </>}
      </DialogContent>
    </Dialog>
  );
}

// ================== SENIOR QUOTE CARD ==================
function SeniorQuoteCard({ quote, token }) {
  const [imageUrl, setImageUrl] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  const loadImage = useCallback(async () => {
    try {
      const response = await axios.get(`${API}/files/${quote.photo_path}`, {
        headers: { Authorization: `Bearer ${token}` },
        responseType: "blob"
      });
      const url = URL.createObjectURL(response.data);
      setImageUrl(url);
    } catch {
      console.error("Failed to load image");
    } finally {
      setIsLoading(false);
    }
  }, [quote.photo_path, token]);

  useEffect(() => {
    if (quote.photo_path) {
      loadImage();
    } else {
      setIsLoading(false);
    }
  }, [quote.photo_path, loadImage]);

  return (
    <div 
      className="bg-[var(--paper)] border-2 border-[var(--ink)] p-6 text-center relative"
      data-testid={`quote-${quote.quote_id}`}
    >
      {/* Photo */}
      <div className="w-32 h-32 mx-auto mb-4 rounded-full overflow-hidden border-4 border-[var(--ink)] bg-[var(--win95-gray)]">
        {isLoading ? (
          <div className="w-full h-full flex items-center justify-center">
            <div className="loading-retro"></div>
          </div>
        ) : imageUrl ? (
          <img src={imageUrl} alt={quote.user_name} className="w-full h-full object-cover" />
        ) : (
          <div className="w-full h-full flex items-center justify-center font-typewriter text-3xl">
            {quote.user_name?.charAt(0).toUpperCase()}
          </div>
        )}
      </div>
      
      {/* Name */}
      <h3 className="font-typewriter text-xl mb-3">{quote.user_name}</h3>
      
      {/* Quote */}
      <blockquote className="font-body italic text-[var(--faded)] leading-relaxed">
        "{quote.quote}"
      </blockquote>
    </div>
  );
}

// ================== SENIOR QUOTE MODAL ==================
function SeniorQuoteModal({ open, onClose, classId, existingQuote, onSaved }) {
  const { token } = useAuth();
  const [file, setFile] = useState(null);
  const [quote, setQuote] = useState(existingQuote?.quote || "");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [existingPhotoUrl, setExistingPhotoUrl] = useState(null);

  useEffect(() => {
    if (existingQuote?.quote) {
      setQuote(existingQuote.quote);
    }
  }, [existingQuote]);

  useEffect(() => {
    if (file) {
      const url = URL.createObjectURL(file);
      setPreviewUrl(url);
      return () => URL.revokeObjectURL(url);
    }
  }, [file]);

  useEffect(() => {
    let objectUrl;
    let cancelled = false;
    if (existingQuote?.photo_path && !file) {
      axios.get(`${API}/files/${existingQuote.photo_path}`, {
        headers: { Authorization: `Bearer ${token}` }, responseType: "blob"
      }).then((response) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(response.data);
        setExistingPhotoUrl(objectUrl);
      }).catch(() => setExistingPhotoUrl(null));
    } else {
      setExistingPhotoUrl(null);
    }
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [existingQuote?.photo_path, file, token]);

  const handleDrop = (e) => {
    e.preventDefault();
    setDragOver(false);
    const droppedFile = e.dataTransfer.files[0];
    if (droppedFile && droppedFile.type.startsWith("image/")) {
      setFile(droppedFile);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!file && !existingQuote) {
      toast.error("Please select a photo");
      return;
    }
    if (!quote.trim()) {
      toast.error("Please enter your quote");
      return;
    }

    setIsSubmitting(true);
    const formData = new FormData();
    if (file) {
      formData.append("file", file);
    } else if (existingQuote?.photo_path) {
      // Re-use existing photo - need to create a dummy file
      const response = await axios.get(`${API}/files/${existingQuote.photo_path}`, {
        headers: { Authorization: `Bearer ${token}` },
        responseType: "blob"
      });
      formData.append("file", response.data, "existing.jpg");
    }
    formData.append("quote", quote);

    try {
      const response = await axios.post(
        `${API}/classes/${classId}/quotes`,
        formData,
        {
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "multipart/form-data"
          }
        }
      );
      toast.success(existingQuote ? "Quote updated!" : "Quote added!");
      onSaved(response.data);
      setFile(null);
      setPreviewUrl(null);
    } catch (error) {
      toast.error(error.response?.data?.detail || "Failed to save quote");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="bg-[var(--paper)] border-2 border-[var(--ink)] max-w-md">
        <DialogHeader>
          <DialogTitle className="font-typewriter text-2xl">
            {existingQuote ? "Edit Your Senior Quote" : "Add Your Senior Quote"}
          </DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Photo Upload */}
          <div>
            <Label className="font-terminal">YOUR PHOTO:</Label>
            <div
              className={`upload-zone p-6 text-center cursor-pointer mt-2 ${dragOver ? "drag-over" : ""}`}
              onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={handleDrop}
              onClick={() => document.getElementById("quote-photo-input").click()}
            >
              <input
                id="quote-photo-input"
                data-testid="quote-photo-input"
                type="file"
                className="hidden"
                accept="image/*"
                onChange={(e) => setFile(e.target.files[0])}
              />
              {previewUrl || existingPhotoUrl ? (
                <div className="w-24 h-24 mx-auto rounded-full overflow-hidden border-2 border-[var(--ink)]">
                  <img 
                    src={previewUrl || existingPhotoUrl} 
                    alt="Preview" 
                    className="w-full h-full object-cover" 
                  />
                </div>
              ) : (
                <>
                  <Image className="w-12 h-12 mx-auto mb-2 text-[var(--faded)]" />
                  <p className="font-terminal text-sm">DROP PHOTO OR CLICK TO UPLOAD</p>
                </>
              )}
            </div>
          </div>

          {/* Quote Input */}
          <div>
            <Label className="font-terminal">YOUR SENIOR QUOTE:</Label>
            <Textarea
              data-testid="quote-text-input"
              value={quote}
              onChange={(e) => setQuote(e.target.value)}
              className="guestbook-input mt-1 min-h-[100px]"
              placeholder="The future belongs to those who believe in the beauty of their dreams..."
              maxLength={300}
              required
            />
            <p className="font-terminal text-xs text-[var(--faded)] mt-1">{quote.length}/300</p>
          </div>

          <button
            data-testid="quote-submit-btn"
            type="submit"
            disabled={isSubmitting || (!file && !existingQuote)}
            className="btn-retro w-full"
          >
            {isSubmitting ? "SAVING..." : existingQuote ? "UPDATE QUOTE" : "ADD QUOTE"}
          </button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ================== UPLOAD MODAL ==================
function UploadModal({ open, onClose, classId, onUploaded }) {
  const { token } = useAuth();
  const [file, setFile] = useState(null);
  const [caption, setCaption] = useState("");
  const [isUploading, setIsUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  const chooseFile = (candidate) => {
    if (!candidate) return;
    const error = getCapsuleFileError(candidate);
    if (error) {
      toast.error(error);
      return;
    }
    setFile(candidate);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragOver(false);
    const droppedFile = e.dataTransfer.files[0];
    chooseFile(droppedFile);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!file) return;

    setIsUploading(true);
    const formData = new FormData();
    formData.append("file", file);
    formData.append("caption", caption);

    try {
      const response = await axios.post(
        `${API}/classes/${classId}/capsule/upload`,
        formData,
        {
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "multipart/form-data"
          }
        }
      );
      toast.success("Memory added!");
      onUploaded(response.data);
      setFile(null);
      setCaption("");
    } catch (error) {
      toast.error(error.response?.data?.detail || "Upload failed");
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="bg-[var(--paper)] border-2 border-[var(--ink)] max-w-md">
        <DialogHeader>
          <DialogTitle className="font-typewriter text-2xl">Add to Time Capsule</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div
            className={`upload-zone p-8 text-center cursor-pointer ${dragOver ? "drag-over" : ""}`}
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={handleDrop}
            onClick={() => document.getElementById("file-input").click()}
          >
            <input
              id="file-input"
              data-testid="upload-file-input"
              type="file"
              className="hidden"
              accept="image/jpeg,image/png,image/gif,image/webp,application/pdf"
              onChange={(e) => { chooseFile(e.target.files[0]); e.target.value = ""; }}
            />
            {file ? (
              <div className="flex items-center justify-center gap-2">
                <FileText className="w-8 h-8" />
                <span className="font-body">{file.name}</span>
                <button type="button" onClick={(e) => { e.stopPropagation(); setFile(null); }}>
                  <X className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <>
                <Upload className="w-12 h-12 mx-auto mb-2 text-[var(--faded)]" />
                <p className="font-terminal">DROP FILE OR CLICK TO UPLOAD</p>
                <p className="font-body text-sm text-[var(--faded)] mt-1">JPG, PNG, GIF, WEBP, or PDF · up to 25 MB</p>
              </>
            )}
          </div>
          <div>
            <Label className="font-terminal">CAPTION (OPTIONAL):</Label>
            <Input
              data-testid="upload-caption"
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              className="guestbook-input mt-1"
              placeholder="What's this memory about?"
            />
          </div>
          <button
            data-testid="upload-submit"
            type="submit"
            disabled={!file || isUploading}
            className="btn-retro w-full"
          >
            {isUploading ? "UPLOADING..." : "ADD TO CAPSULE"}
          </button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ================== BULLETIN BOARD ==================
function BulletinBoard() {
  const { user_id } = useParams();
  const { user, token } = useAuth();
  const navigate = useNavigate();
  const [boardData, setBoardData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [showAddPostIt, setShowAddPostIt] = useState(false);
  const [showAddPhoto, setShowAddPhoto] = useState(false);
  const [selectedPostIt, setSelectedPostIt] = useState(null);
  const [selectedPhoto, setSelectedPhoto] = useState(null);

  const fetchBoard = useCallback(async () => {
    try {
      const response = await api.get(`/boards/${user_id}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setBoardData(response.data);
    } catch (error) {
      toast.error("Failed to load board");
      navigate("/dashboard");
    } finally {
      setIsLoading(false);
    }
  }, [user_id, token, navigate]);

  useEffect(() => {
    if (!user) {
      navigate("/auth");
      return;
    }
    fetchBoard();
  }, [user, navigate, fetchBoard]);

  const isOwnBoard = !DEMO_MODE && user?.user_id === user_id;

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--paper)]">
        <div className="loading-retro"></div>
      </div>
    );
  }

  // Combine post-its and photos for the grid
  const boardItems = [
    ...(boardData?.postits || []).map(p => ({ ...p, type: "postit" })),
    ...(boardData?.photos || []).map(p => ({ ...p, type: "photo" }))
  ].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

  return (
    <div className="min-h-screen cork-bg">
      {/* Header */}
      <header className="sticky-header px-4 py-3 bg-[var(--paper)]">
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          <Link to="/dashboard" className="flex items-center gap-2 font-terminal text-[var(--faded)] hover:text-[var(--ink)]">
            <ChevronLeft className="w-4 h-4" /> BACK
          </Link>
          <Link
            to={`/profile/${user?.user_id}`}
            aria-label={`Open ${user?.name || "your"} profile`}
            title="View and edit your profile"
            className="font-terminal text-sm hover:text-[var(--faded)] transition-colors"
          >
            {user?.name}
          </Link>
        </div>
      </header>

      {/* Board Header */}
      <div className="max-w-6xl mx-auto px-4 py-6">
        <div className="bg-[var(--paper)] border-2 border-[var(--ink)] p-4 mb-6 inline-block">
          <h1 className="font-typewriter text-2xl sm:text-3xl">
            {isOwnBoard ? "My Bulletin Board" : `${boardData?.board_owner?.name}'s Board`}
          </h1>
          <p className="font-terminal text-sm text-[var(--faded)]">
            {DEMO_MODE ? "Guest preview · sample notes and photos" : isOwnBoard ? "See what your classmates wrote about you!" : "Leave a note or photo!"}
          </p>
        </div>

        {!DEMO_MODE && !isOwnBoard && (
          <div className="flex gap-2 mb-6">
            <button
              data-testid="add-postit-btn"
              onClick={() => setShowAddPostIt(true)}
              className="btn-retro flex items-center gap-2"
            >
              <MessageSquare className="w-4 h-4" /> ADD POST-IT
            </button>
            <button
              data-testid="add-photo-btn"
              onClick={() => setShowAddPhoto(true)}
              className="btn-retro flex items-center gap-2"
            >
              <Image className="w-4 h-4" /> ADD PHOTO
            </button>
          </div>
        )}

        {/* Board Grid */}
        {boardItems.length === 0 ? (
          <div className="bg-[var(--paper)] empty-state">
            <MessageSquare className="w-16 h-16 mx-auto mb-4 text-[var(--faded)]" />
            <h2 className="font-typewriter text-xl mb-2">Empty Board</h2>
            <p className="font-body text-[var(--faded)]">
              {isOwnBoard ? "No notes yet. Share your board with classmates!" : "Be the first to leave a note!"}
            </p>
          </div>
        ) : (
          <div className="bulletin-grid">
            {boardItems.map((item, i) => 
              item.type === "postit" ? (
                <div
                  key={item.postit_id}
                  data-testid={`postit-${item.postit_id}`}
                  onClick={() => setSelectedPostIt(item)}
                  className={`postit postit-${item.color} rotate-slight-${(i % 5) + 1} cursor-pointer`}
                >
                  <div className="thumbtack"></div>
                  <p className="font-body text-sm line-clamp-4">{item.message}</p>
                  <p className="font-terminal text-xs text-[var(--faded)] mt-3">- {item.author_name}</p>
                </div>
              ) : (
                <BoardPhotoCard
                  key={item.photo_id}
                  photo={item}
                  token={token}
                  index={i}
                  onClick={() => setSelectedPhoto(item)}
                />
              )
            )}
          </div>
        )}
      </div>

      {/* Add Post-It Modal */}
      <AddPostItModal
        open={showAddPostIt}
        onClose={() => setShowAddPostIt(false)}
        boardOwnerId={user_id}
        onAdded={(postit) => {
          setBoardData({
            ...boardData,
            postits: [postit, ...(boardData?.postits || [])]
          });
          setShowAddPostIt(false);
        }}
      />

      {/* Add Photo Modal */}
      <AddPhotoModal
        open={showAddPhoto}
        onClose={() => setShowAddPhoto(false)}
        boardOwnerId={user_id}
        onAdded={(photo) => {
          setBoardData({
            ...boardData,
            photos: [photo, ...(boardData?.photos || [])]
          });
          setShowAddPhoto(false);
        }}
      />

      {/* Post-It Zoom Modal */}
      <PostItZoomModal
        postit={selectedPostIt}
        onClose={() => setSelectedPostIt(null)}
        isOwnBoard={isOwnBoard}
        onReport={(itemId, itemType) => {
          // Remove reported item from view
          if (itemType === "postit") {
            setBoardData({
              ...boardData,
              postits: boardData.postits.filter(p => p.postit_id !== itemId)
            });
          }
        }}
      />

      {/* Photo Flip Modal */}
      <PhotoFlipModal
        photo={selectedPhoto}
        token={token}
        onClose={() => setSelectedPhoto(null)}
        isOwnBoard={isOwnBoard}
        onReport={(itemId, itemType) => {
          // Remove reported item from view
          if (itemType === "photo") {
            setBoardData({
              ...boardData,
              photos: boardData.photos.filter(p => p.photo_id !== itemId)
            });
          }
        }}
      />
    </div>
  );
}

// ================== BOARD PHOTO CARD ==================
function BoardPhotoCard({ photo, token, index, onClick }) {
  const [imageUrl, setImageUrl] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  const loadImage = useCallback(async () => {
    try {
      const response = await axios.get(`${API}/files/${photo.storage_path}`, {
        headers: { Authorization: `Bearer ${token}` },
        responseType: "blob"
      });
      const url = URL.createObjectURL(response.data);
      setImageUrl(url);
    } catch {
      console.error("Failed to load image");
    } finally {
      setIsLoading(false);
    }
  }, [photo.storage_path, token]);

  useEffect(() => {
    loadImage();
  }, [loadImage]);

  return (
    <div
      data-testid={`board-photo-${photo.photo_id}`}
      onClick={onClick}
      className={`polaroid polaroid-rotate-${(index % 3) + 1} cursor-pointer relative`}
    >
      <div className="thumbtack"></div>
      <div className="aspect-square bg-[var(--win95-gray)] overflow-hidden">
        {isLoading ? (
          <div className="w-full h-full flex items-center justify-center">
            <div className="loading-retro"></div>
          </div>
        ) : imageUrl ? (
          <img src={imageUrl} alt="Memory" className="w-full h-full object-cover" />
        ) : (
          <div className="w-full h-full flex items-center justify-center">
            <Image className="w-12 h-12 text-[var(--faded)]" />
          </div>
        )}
      </div>
      <p className="font-typewriter text-center text-sm mt-2 truncate">From {photo.author_name}</p>
      {photo.back_note && (
        <p className="font-terminal text-xs text-center text-[var(--faded)]">(click to flip)</p>
      )}
    </div>
  );
}

// ================== ADD POST-IT MODAL ==================
function AddPostItModal({ open, onClose, boardOwnerId, onAdded }) {
  const { token } = useAuth();
  const [message, setMessage] = useState("");
  const [color, setColor] = useState("yellow");
  const [isLoading, setIsLoading] = useState(false);

  const colors = ["yellow", "pink", "blue", "green"];

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsLoading(true);

    try {
      const response = await api.post(`/boards/${boardOwnerId}/postits`, {
        message,
        color
      }, {
        headers: { Authorization: `Bearer ${token}` }
      });
      toast.success("Post-it added!");
      onAdded(response.data);
      setMessage("");
      setColor("yellow");
    } catch (error) {
      toast.error(error.response?.data?.detail || "Failed to add post-it");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="bg-[var(--paper)] border-2 border-[var(--ink)] max-w-md">
        <DialogHeader>
          <DialogTitle className="font-typewriter text-2xl">Write a Post-It</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <Label className="font-terminal">YOUR MESSAGE:</Label>
            <Textarea
              data-testid="postit-message"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="guestbook-input mt-1 min-h-[120px]"
              placeholder="Write something nice..."
              required
              maxLength={500}
            />
            <p className="font-terminal text-xs text-[var(--faded)] mt-1">{message.length}/500</p>
          </div>
          <div>
            <Label className="font-terminal">PICK A COLOR:</Label>
            <div className="flex gap-3 mt-2">
              {colors.map((c) => (
                <button
                  key={c}
                  type="button"
                  data-testid={`color-${c}`}
                  onClick={() => setColor(c)}
                  className={`color-option postit-${c} ${color === c ? "selected" : ""}`}
                />
              ))}
            </div>
          </div>
          <button
            data-testid="postit-submit"
            type="submit"
            disabled={isLoading || !message.trim()}
            className="btn-retro w-full"
          >
            {isLoading ? "POSTING..." : "STICK IT!"}
          </button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ================== ADD PHOTO MODAL ==================
function AddPhotoModal({ open, onClose, boardOwnerId, onAdded }) {
  const { token } = useAuth();
  const [file, setFile] = useState(null);
  const [backNote, setBackNote] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  const handleDrop = (e) => {
    e.preventDefault();
    setDragOver(false);
    const droppedFile = e.dataTransfer.files[0];
    if (droppedFile && droppedFile.type.startsWith("image/")) {
      setFile(droppedFile);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!file) return;

    setIsLoading(true);
    const formData = new FormData();
    formData.append("file", file);
    formData.append("back_note", backNote);

    try {
      const response = await axios.post(
        `${API}/boards/${boardOwnerId}/photos`,
        formData,
        {
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "multipart/form-data"
          }
        }
      );
      toast.success("Photo added!");
      onAdded(response.data);
      setFile(null);
      setBackNote("");
    } catch (error) {
      toast.error(error.response?.data?.detail || "Upload failed");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="bg-[var(--paper)] border-2 border-[var(--ink)] max-w-md">
        <DialogHeader>
          <DialogTitle className="font-typewriter text-2xl">Add a Photo</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div
            className={`upload-zone p-8 text-center cursor-pointer ${dragOver ? "drag-over" : ""}`}
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={handleDrop}
            onClick={() => document.getElementById("photo-input").click()}
          >
            <input
              id="photo-input"
              data-testid="photo-file-input"
              type="file"
              className="hidden"
              accept="image/*"
              onChange={(e) => setFile(e.target.files[0])}
            />
            {file ? (
              <div className="flex items-center justify-center gap-2">
                <Image className="w-8 h-8" />
                <span className="font-body">{file.name}</span>
                <button type="button" onClick={(e) => { e.stopPropagation(); setFile(null); }}>
                  <X className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <>
                <Image className="w-12 h-12 mx-auto mb-2 text-[var(--faded)]" />
                <p className="font-terminal">DROP PHOTO OR CLICK TO UPLOAD</p>
              </>
            )}
          </div>
          <div>
            <Label className="font-terminal">NOTE ON THE BACK (OPTIONAL):</Label>
            <Textarea
              data-testid="photo-back-note"
              value={backNote}
              onChange={(e) => setBackNote(e.target.value)}
              className="guestbook-input mt-1"
              placeholder="Write something on the back of the photo..."
              maxLength={300}
            />
          </div>
          <button
            data-testid="photo-submit"
            type="submit"
            disabled={!file || isLoading}
            className="btn-retro w-full"
          >
            {isLoading ? "UPLOADING..." : "PIN IT!"}
          </button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ================== POST-IT ZOOM MODAL ==================
function PostItZoomModal({ postit, onClose, isOwnBoard, onReport }) {
  const { token } = useAuth();
  const [reportData, setReportData] = useState(null);
  const [showReportForm, setShowReportForm] = useState(false);
  const [reportReason, setReportReason] = useState("");
  const [isReporting, setIsReporting] = useState(false);

  const fetchReportData = useCallback(async () => {
    if (!postit) return;
    try {
      const response = await api.get(`/reports/postit/${postit.postit_id}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setReportData(response.data);
    } catch {
      // ignore
    }
  }, [postit, token]);

  useEffect(() => {
    if (postit) fetchReportData();
  }, [postit, fetchReportData]);

  const handleReport = async () => {
    setIsReporting(true);
    try {
      const response = await api.post(`/reports/postit/${postit.postit_id}`, {
        reason: reportReason
      }, {
        headers: { Authorization: `Bearer ${token}` }
      });
      toast.success(response.data.message);
      if (response.data.removed) {
        onReport && onReport(postit.postit_id, "postit");
        onClose();
      } else {
        fetchReportData();
        setShowReportForm(false);
        setReportReason("");
      }
    } catch (error) {
      toast.error(error.response?.data?.detail || "Failed to report");
    } finally {
      setIsReporting(false);
    }
  };

  if (!postit) return null;

  return (
    <Dialog open={!!postit} onOpenChange={onClose}>
      <DialogContent className={`postit-${postit.color} border-4 border-[var(--ink)] max-w-md p-8 zoom-modal`}>
        <div className="thumbtack"></div>
        <p className="font-body text-lg leading-relaxed whitespace-pre-wrap">{postit.message}</p>
        <div className="mt-6 pt-4 border-t border-[var(--ink)]/20">
          <p className="font-typewriter">- {postit.author_name}</p>
          <p className="font-terminal text-xs text-[var(--faded)] mt-1">
            {new Date(postit.created_at).toLocaleDateString()}
          </p>
        </div>

        {!DEMO_MODE && <>
        {/* Report Section */}
        <div className="mt-4 pt-4 border-t border-[var(--ink)]/20">
          {reportData?.report_count > 0 && (
            <p className="font-terminal text-xs text-red-600 mb-2">
              <AlertTriangle className="w-3 h-3 inline mr-1" />
              {reportData.report_count} report{reportData.report_count > 1 ? "s" : ""}
            </p>
          )}
          
          {/* Show reporters to board owner */}
          {isOwnBoard && reportData?.reporters?.length > 0 && (
            <div className="mb-3 p-2 bg-white/50 rounded text-xs">
              <p className="font-terminal mb-1">REPORTED BY:</p>
              {reportData.reporters.map((r, i) => (
                <p key={i} className="font-body">
                  • {r.name} {r.reason && `- "${r.reason}"`}
                </p>
              ))}
            </div>
          )}

          {!reportData?.user_has_reported && !showReportForm && (
            <button
              data-testid="report-postit-btn"
              onClick={() => setShowReportForm(true)}
              className="font-terminal text-xs text-[var(--faded)] hover:text-red-600 flex items-center gap-1"
            >
              <Flag className="w-3 h-3" /> REPORT THIS POST-IT
            </button>
          )}

          {showReportForm && (
            <div className="mt-2">
              <Input
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                placeholder="Reason (optional)"
                className="guestbook-input text-sm mb-2"
              />
              <div className="flex gap-2">
                <button
                  onClick={handleReport}
                  disabled={isReporting}
                  className="btn-retro text-xs px-3 py-1 bg-red-200"
                >
                  {isReporting ? "..." : "SUBMIT"}
                </button>
                <button
                  onClick={() => setShowReportForm(false)}
                  className="btn-retro text-xs px-3 py-1"
                >
                  CANCEL
                </button>
              </div>
            </div>
          )}

          {reportData?.user_has_reported && (
            <p className="font-terminal text-xs text-[var(--faded)]">
              You have reported this post-it
            </p>
          )}
        </div>
        </>}
      </DialogContent>
    </Dialog>
  );
}

// ================== PHOTO FLIP MODAL ==================
function PhotoFlipModal({ photo, token, onClose, isOwnBoard, onReport }) {
  const [imageUrl, setImageUrl] = useState(null);
  const [isFlipped, setIsFlipped] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [reportData, setReportData] = useState(null);
  const [showReportForm, setShowReportForm] = useState(false);
  const [reportReason, setReportReason] = useState("");
  const [isReporting, setIsReporting] = useState(false);

  const loadImage = useCallback(async () => {
    if (!photo) return;
    try {
      const response = await axios.get(`${API}/files/${photo.storage_path}`, {
        headers: { Authorization: `Bearer ${token}` },
        responseType: "blob"
      });
      const url = URL.createObjectURL(response.data);
      setImageUrl(url);
    } catch {
      console.error("Failed to load image");
    } finally {
      setIsLoading(false);
    }
  }, [photo, token]);

  const fetchReportData = useCallback(async () => {
    if (!photo) return;
    try {
      const response = await api.get(`/reports/photo/${photo.photo_id}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setReportData(response.data);
    } catch {
      // ignore
    }
  }, [photo, token]);

  useEffect(() => {
    if (photo) {
      setIsFlipped(false);
      loadImage();
      fetchReportData();
    }
  }, [photo, loadImage, fetchReportData]);

  const handleReport = async (e) => {
    e.stopPropagation();
    setIsReporting(true);
    try {
      const response = await api.post(`/reports/photo/${photo.photo_id}`, {
        reason: reportReason
      }, {
        headers: { Authorization: `Bearer ${token}` }
      });
      toast.success(response.data.message);
      if (response.data.removed) {
        onReport && onReport(photo.photo_id, "photo");
        onClose();
      } else {
        fetchReportData();
        setShowReportForm(false);
        setReportReason("");
      }
    } catch (error) {
      toast.error(error.response?.data?.detail || "Failed to report");
    } finally {
      setIsReporting(false);
    }
  };

  if (!photo) return null;

  return (
    <Dialog open={!!photo} onOpenChange={onClose}>
      <DialogContent className="bg-transparent border-none shadow-none max-w-md p-0">
        <div 
          className={`flip-card ${isFlipped ? "flipped" : ""}`}
          onClick={() => setIsFlipped(!isFlipped)}
        >
          <div className="flip-card-inner">
            {/* Front - Photo */}
            <div className="flip-card-front polaroid">
              <div className="aspect-square bg-[var(--win95-gray)] overflow-hidden">
                {isLoading ? (
                  <div className="w-full h-full flex items-center justify-center">
                    <div className="loading-retro"></div>
                  </div>
                ) : imageUrl ? (
                  <img src={imageUrl} alt="Memory" className="w-full h-full object-cover" />
                ) : null}
              </div>
              <p className="font-typewriter text-center mt-2">From {photo.author_name}</p>
              {photo.back_note && (
                <p className="font-terminal text-xs text-center text-[var(--faded)]">(click to flip)</p>
              )}
            </div>
            {/* Back - Note */}
            <div className="flip-card-back">
              {photo.back_note ? (
                <>
                  <p className="font-body text-center italic leading-relaxed text-lg">"{photo.back_note}"</p>
                  <p className="font-typewriter text-sm mt-4">- {photo.author_name}</p>
                </>
              ) : (
                <p className="font-terminal text-[var(--faded)]">NO NOTE ON BACK</p>
              )}
              <p className="font-terminal text-xs text-[var(--faded)] mt-4">(click to flip back)</p>
            </div>
          </div>
        </div>

        {!DEMO_MODE && <>
        {/* Report Section - Outside the flip card */}
        <div className="mt-4 bg-[var(--paper)] p-4 border-2 border-[var(--ink)]" onClick={(e) => e.stopPropagation()}>
          {reportData?.report_count > 0 && (
            <p className="font-terminal text-xs text-red-600 mb-2">
              <AlertTriangle className="w-3 h-3 inline mr-1" />
              {reportData.report_count} report{reportData.report_count > 1 ? "s" : ""}
            </p>
          )}
          
          {/* Show reporters to board owner */}
          {isOwnBoard && reportData?.reporters?.length > 0 && (
            <div className="mb-3 p-2 bg-white/50 rounded text-xs">
              <p className="font-terminal mb-1">REPORTED BY:</p>
              {reportData.reporters.map((r, i) => (
                <p key={i} className="font-body">
                  • {r.name} {r.reason && `- "${r.reason}"`}
                </p>
              ))}
            </div>
          )}

          {!reportData?.user_has_reported && !showReportForm && (
            <button
              data-testid="report-photo-btn"
              onClick={(e) => { e.stopPropagation(); setShowReportForm(true); }}
              className="font-terminal text-xs text-[var(--faded)] hover:text-red-600 flex items-center gap-1"
            >
              <Flag className="w-3 h-3" /> REPORT THIS PHOTO
            </button>
          )}

          {showReportForm && (
            <div className="mt-2">
              <Input
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                onClick={(e) => e.stopPropagation()}
                placeholder="Reason (optional)"
                className="guestbook-input text-sm mb-2"
              />
              <div className="flex gap-2">
                <button
                  onClick={handleReport}
                  disabled={isReporting}
                  className="btn-retro text-xs px-3 py-1 bg-red-200"
                >
                  {isReporting ? "..." : "SUBMIT"}
                </button>
                <button
                  onClick={(e) => { e.stopPropagation(); setShowReportForm(false); }}
                  className="btn-retro text-xs px-3 py-1"
                >
                  CANCEL
                </button>
              </div>
            </div>
          )}

          {reportData?.user_has_reported && (
            <p className="font-terminal text-xs text-[var(--faded)]">
              You have reported this photo
            </p>
          )}
        </div>
        </>}
      </DialogContent>
    </Dialog>
  );
}

// ================== PROFILE PAGE ==================
const PROFILE_QUESTIONS = [
  { key: "favorite_movie", label: "Favorite Movie", icon: "🎬" },
  { key: "ten_year_vision", label: "Where do you see yourself in 10 years?", icon: "🔮" },
  { key: "future_self_message", label: "Message to your future self", icon: "💌" },
  { key: "favorite_memory", label: "Favorite high school memory", icon: "✨" },
  { key: "dream_job", label: "Dream job", icon: "💼" },
  { key: "life_motto", label: "Life motto", icon: "📜" },
  { key: "biggest_achievement", label: "Biggest achievement", icon: "🏆" },
  { key: "advice_to_freshmen", label: "Advice to freshmen", icon: "💡" },
  { key: "bucket_list_item", label: "One bucket list item", icon: "📝" },
  { key: "song_of_my_life", label: "Song that defines your life", icon: "🎵" }
];

const THEME_PRESETS = {
  default: {
    name: "MySpace Classic",
    bg_color_1: "#1a1a2e",
    bg_color_2: "#16213e", 
    bg_color_3: "#0f3460",
    accent_color: "#ff006e",
    accent_color_2: "#8338ec",
    text_color: "#ffffff",
    section_bg: "rgba(255,255,255,0.95)"
  },
  pink: {
    name: "Pink Dream",
    bg_color_1: "#2d132c",
    bg_color_2: "#801336",
    bg_color_3: "#c72c41",
    accent_color: "#ff6b9d",
    accent_color_2: "#ff9ecb",
    text_color: "#ffffff",
    section_bg: "rgba(255,240,245,0.95)"
  },
  ocean: {
    name: "Ocean Wave",
    bg_color_1: "#0a192f",
    bg_color_2: "#112240",
    bg_color_3: "#1d3557",
    accent_color: "#00d9ff",
    accent_color_2: "#64ffda",
    text_color: "#ccd6f6",
    section_bg: "rgba(240,255,255,0.95)"
  },
  forest: {
    name: "Forest Vibes",
    bg_color_1: "#1a1a1a",
    bg_color_2: "#2d3a2d",
    bg_color_3: "#3d4f3d",
    accent_color: "#00ff88",
    accent_color_2: "#88ff00",
    text_color: "#e0ffe0",
    section_bg: "rgba(240,255,240,0.95)"
  },
  sunset: {
    name: "Sunset Glow",
    bg_color_1: "#1a1423",
    bg_color_2: "#2e1a47",
    bg_color_3: "#4a1942",
    accent_color: "#ff7b00",
    accent_color_2: "#ffb700",
    text_color: "#fff5e6",
    section_bg: "rgba(255,250,240,0.95)"
  },
  retro: {
    name: "Y2K Retro",
    bg_color_1: "#000033",
    bg_color_2: "#000066",
    bg_color_3: "#000099",
    accent_color: "#00ffff",
    accent_color_2: "#ff00ff",
    text_color: "#00ff00",
    section_bg: "rgba(0,0,51,0.9)"
  },
  emo: {
    name: "Emo Kid",
    bg_color_1: "#0d0d0d",
    bg_color_2: "#1a1a1a",
    bg_color_3: "#262626",
    accent_color: "#ff0055",
    accent_color_2: "#ff0000",
    text_color: "#cccccc",
    section_bg: "rgba(30,30,30,0.95)"
  },
  pastel: {
    name: "Soft Pastel",
    bg_color_1: "#e8d5e0",
    bg_color_2: "#d5e8e0",
    bg_color_3: "#e0e8d5",
    accent_color: "#9b59b6",
    accent_color_2: "#3498db",
    text_color: "#2c3e50",
    section_bg: "rgba(255,255,255,0.9)"
  }
};

function getThemeColors(profile) {
  // If user has custom colors, use those
  if (profile?.bg_color_1) {
    return {
      bg_color_1: profile.bg_color_1,
      bg_color_2: profile.bg_color_2 || profile.bg_color_1,
      bg_color_3: profile.bg_color_3 || profile.bg_color_1,
      accent_color: profile.accent_color || "#ff006e",
      accent_color_2: profile.accent_color || "#8338ec",
      text_color: profile.text_color || "#ffffff",
      section_bg: profile.section_bg || "rgba(255,255,255,0.95)"
    };
  }
  // If user has a preset selected, use that
  if (profile?.theme_preset && THEME_PRESETS[profile.theme_preset]) {
    return THEME_PRESETS[profile.theme_preset];
  }
  // Default theme
  return THEME_PRESETS.default;
}

function ProfilePage() {
  const { user_id } = useParams();
  const { user, token } = useAuth();
  const navigate = useNavigate();
  const [profileData, setProfileData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [showEditModal, setShowEditModal] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [audioBlob, setAudioBlob] = useState(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);
  const audioRef = useRef(null);
  const recordingTimerRef = useRef(null);
  const [recordingTime, setRecordingTime] = useState(0);
  const [profilePhotoUrl, setProfilePhotoUrl] = useState(null);

  const isOwnProfile = user?.user_id === user_id;

  useEffect(() => {
    let objectUrl;
    let cancelled = false;
    const photoPath = profileData?.profile?.profile_photo_path;
    if (!photoPath) {
      setProfilePhotoUrl(null);
      return undefined;
    }
    axios.get(`${API}/files/${photoPath}`, {
      headers: { Authorization: `Bearer ${token}` }, responseType: "blob"
    }).then((response) => {
      if (cancelled) return;
      objectUrl = URL.createObjectURL(response.data);
      setProfilePhotoUrl(objectUrl);
    }).catch(() => setProfilePhotoUrl(null));
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [profileData?.profile?.profile_photo_path, token]);

  const fetchProfile = useCallback(async () => {
    try {
      const response = await api.get(`/profiles/${user_id}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setProfileData(response.data);
    } catch (error) {
      toast.error("Failed to load profile");
      navigate("/dashboard");
    } finally {
      setIsLoading(false);
    }
  }, [user_id, token, navigate]);

  useEffect(() => {
    if (!user) {
      navigate("/auth");
      return;
    }
    fetchProfile();
  }, [user, navigate, fetchProfile]);

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaRecorderRef.current = new MediaRecorder(stream);
      audioChunksRef.current = [];

      mediaRecorderRef.current.ondataavailable = (e) => {
        audioChunksRef.current.push(e.data);
      };

      mediaRecorderRef.current.onstop = () => {
        const blob = new Blob(audioChunksRef.current, { type: "audio/webm" });
        setAudioBlob(blob);
        stream.getTracks().forEach(track => track.stop());
      };

      mediaRecorderRef.current.start();
      setIsRecording(true);
      setRecordingTime(0);

      // Auto-stop after 15 seconds
      recordingTimerRef.current = setInterval(() => {
        setRecordingTime(prev => {
          if (prev >= 15) {
            stopRecording();
            return 15;
          }
          return prev + 1;
        });
      }, 1000);

    } catch (error) {
      toast.error("Could not access microphone");
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
    clearInterval(recordingTimerRef.current);
  };

  const saveVoiceMemo = async () => {
    if (!audioBlob) return;

    const formData = new FormData();
    formData.append("file", audioBlob, "voice_memo.webm");

    try {
      await axios.post(`${API}/profiles/me/voice`, formData, {
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "multipart/form-data"
        }
      });
      toast.success("Voice memo saved!");
      setAudioBlob(null);
      fetchProfile();
    } catch (error) {
      toast.error("Failed to save voice memo");
    }
  };

  const playAudio = async (path) => {
    if (audioRef.current) {
      audioRef.current.pause();
    }
    try {
      const response = await axios.get(`${API}/files/${path}`, {
        headers: { Authorization: `Bearer ${token}` },
        responseType: "blob"
      });
      const url = URL.createObjectURL(response.data);
      audioRef.current = new Audio(url);
      audioRef.current.onended = () => setIsPlaying(false);
      audioRef.current.play();
      setIsPlaying(true);
    } catch {
      toast.error("Failed to play audio");
    }
  };

  const stopAudio = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      setIsPlaying(false);
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#1a1a2e]">
        <div className="loading-retro"></div>
      </div>
    );
  }

  const profile = profileData?.profile || {};
  const profileUser = profileData?.user || {};
  const profileClassYear = profile.graduation_year || new Date().getFullYear();
  const seniorQuotes = profileData?.senior_quotes || [];
  const theme = getThemeColors(profile);

  // Get profile photo URL
  const getProfilePhotoUrl = () => {
    if (profile.profile_photo_path) {
      return profilePhotoUrl;
    }
    if (profileUser.picture) {
      return profileUser.picture;
    }
    return null;
  };

  const uploadProfilePhoto = async (file) => {
    const formData = new FormData();
    formData.append("file", file);
    try {
      await axios.post(`${API}/profiles/me/photo`, formData, {
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "multipart/form-data"
        }
      });
      toast.success("Profile photo updated!");
      fetchProfile();
    } catch (error) {
      toast.error("Failed to upload photo");
    }
  };

  return (
    <div 
      className="min-h-screen"
      style={{
        background: `linear-gradient(180deg, ${theme.bg_color_1} 0%, ${theme.bg_color_2} 50%, ${theme.bg_color_3} 100%)`
      }}
    >
      {/* Marquee Banner */}
      <div 
        className="py-2 text-center font-terminal overflow-hidden"
        style={{
          background: `linear-gradient(90deg, ${theme.accent_color}, ${theme.accent_color_2}, ${theme.accent_color})`,
          backgroundSize: '200% 100%',
          animation: 'gradient-scroll 3s linear infinite',
          color: 'white'
        }}
      >
        ★彡 Welcome to {profileUser.name}'s Profile! 彡★ Thanks for stopping by! ★彡 Class of {profileClassYear} 彡★
      </div>

      {/* Header */}
      <div style={{ background: `linear-gradient(90deg, ${theme.accent_color}, ${theme.accent_color_2})`, padding: '3px' }}>
        <div style={{ background: theme.bg_color_1, padding: '1rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <button 
            onClick={() => navigate(-1)} 
            className="myspace-link"
            style={{ color: theme.accent_color }}
          >
            ← BACK
          </button>
          <div className="flex items-center gap-4">
            <span className="myspace-online-now">
              <span className="w-2 h-2 bg-green-400 rounded-full"></span>
              ONLINE NOW
            </span>
            {isOwnProfile && (
              <button
                data-testid="edit-profile-btn"
                onClick={() => setShowEditModal(true)}
                className="myspace-link"
                style={{ color: theme.accent_color }}
              >
                EDIT PROFILE
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="myspace-container">
        <div className="myspace-layout">
          {/* Left Sidebar */}
          <div className="myspace-sidebar">
            {/* Profile Photo */}
            <div style={{ background: theme.section_bg, border: '3px solid #000', marginBottom: '1rem', position: 'relative' }}>
              <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: '25px', background: `linear-gradient(90deg, ${theme.accent_color}, ${theme.accent_color_2})` }}></div>
              <div style={{ padding: '1rem', paddingTop: '2rem' }}>
                <div style={{ border: '4px solid #000', padding: '4px', background: `linear-gradient(45deg, ${theme.accent_color}, ${theme.accent_color_2})` }}>
                  <div style={{ border: '2px solid #000', background: '#fff', padding: '2px' }}>
                    {getProfilePhotoUrl() ? (
                      <img 
                        src={getProfilePhotoUrl()} 
                        alt={profileUser.name} 
                        className="w-full aspect-square object-cover"
                      />
                    ) : (
                      <div className="w-full aspect-square flex items-center justify-center" style={{ background: `linear-gradient(135deg, ${theme.accent_color}, ${theme.accent_color_2})` }}>
                        <span className="text-6xl text-white font-typewriter">
                          {profileUser.name?.charAt(0).toUpperCase()}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
                
                {isOwnProfile && (
                  <div className="mt-3">
                    <input
                      type="file"
                      id="profile-photo-upload"
                      className="hidden"
                      accept="image/*"
                      onChange={(e) => e.target.files[0] && uploadProfilePhoto(e.target.files[0])}
                    />
                    <button
                      onClick={() => document.getElementById("profile-photo-upload").click()}
                      className="myspace-link w-full text-center text-sm"
                      style={{ color: theme.accent_color }}
                    >
                      📷 UPLOAD PHOTO
                    </button>
                  </div>
                )}

                <h1 className="font-typewriter text-2xl text-center mt-4" style={{ color: theme.accent_color }}>
                  {profileUser.name}
                </h1>

                {/* Mood */}
                <div className="myspace-mood mt-3">
                  <strong>Mood:</strong> {profile.mood || (profile.life_motto ? "✨ " + profile.life_motto.slice(0, 30) + "..." : "😊 Feeling good!")}
                </div>
              </div>
            </div>

            {/* Contact / Links */}
            <div style={{ background: theme.section_bg, border: '3px solid #000', marginBottom: '1rem', position: 'relative' }}>
              <span className="myspace-section-title" style={{ background: `linear-gradient(90deg, ${theme.accent_color}, ${theme.accent_color_2})` }}>CONTACTING {profileUser.name?.split(' ')[0]?.toUpperCase()}</span>
              <div style={{ padding: '1rem', paddingTop: '2rem' }}>
                <div className="myspace-links flex-col">
                  <Link to={`/board/${user_id}`} className="myspace-link w-full text-center" style={{ color: theme.accent_color }}>
                    📝 VIEW MY BOARD
                  </Link>
                  {profile.instagram && (
                    <a href={`https://instagram.com/${profile.instagram}`} target="_blank" rel="noopener noreferrer" className="myspace-link w-full text-center">
                      📸 Instagram: @{profile.instagram}
                    </a>
                  )}
                  {profile.twitter && (
                    <a href={`https://twitter.com/${profile.twitter}`} target="_blank" rel="noopener noreferrer" className="myspace-link w-full text-center">
                      🐦 Twitter: @{profile.twitter}
                    </a>
                  )}
                  {profile.tiktok && (
                    <a href={`https://tiktok.com/@${profile.tiktok}`} target="_blank" rel="noopener noreferrer" className="myspace-link w-full text-center">
                      🎵 TikTok: @{profile.tiktok}
                    </a>
                  )}
                  {profile.snapchat && (
                    <span className="myspace-link w-full text-center">
                      👻 Snap: {profile.snapchat}
                    </span>
                  )}
                  {profile.linkedin && (
                    <a href={`https://linkedin.com/in/${profile.linkedin}`} target="_blank" rel="noopener noreferrer" className="myspace-link w-full text-center">
                      💼 LinkedIn
                    </a>
                  )}
                </div>
              </div>
            </div>

            {/* Blinkies */}
            <div style={{ background: theme.section_bg, border: '3px solid #000', marginBottom: '1rem', position: 'relative' }}>
              <span className="myspace-section-title" style={{ background: `linear-gradient(90deg, ${theme.accent_color}, ${theme.accent_color_2})` }}>★ BLINKIES ★</span>
              <div style={{ padding: 0 }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', padding: '0.5rem', background: '#000' }}>
                  <span style={{ background: `linear-gradient(90deg, ${theme.accent_color}, ${theme.accent_color_2})`, color: 'white', padding: '0.25rem 0.5rem', fontFamily: 'VT323, monospace', fontSize: '0.8rem', animation: 'sparkle 0.5s infinite alternate' }}>Class of {profileClassYear}</span>
                  <span style={{ background: `linear-gradient(90deg, ${theme.accent_color}, ${theme.accent_color_2})`, color: 'white', padding: '0.25rem 0.5rem', fontFamily: 'VT323, monospace', fontSize: '0.8rem', animation: 'sparkle 0.5s infinite alternate' }}>♡ Friends Forever ♡</span>
                  <span style={{ background: `linear-gradient(90deg, ${theme.accent_color}, ${theme.accent_color_2})`, color: 'white', padding: '0.25rem 0.5rem', fontFamily: 'VT323, monospace', fontSize: '0.8rem', animation: 'sparkle 0.5s infinite alternate' }}>✿ Living My Best Life ✿</span>
                  <span style={{ background: `linear-gradient(90deg, ${theme.accent_color}, ${theme.accent_color_2})`, color: 'white', padding: '0.25rem 0.5rem', fontFamily: 'VT323, monospace', fontSize: '0.8rem', animation: 'sparkle 0.5s infinite alternate' }}>★ Senior Year ★</span>
                </div>
              </div>
            </div>
          </div>

          {/* Main Content */}
          <div className="flex-1">
            {/* Voice Memo - Music Player Style */}
            <div style={{ background: theme.section_bg, border: '3px solid #000', marginBottom: '1rem', position: 'relative' }}>
              <span className="myspace-section-title" style={{ background: `linear-gradient(90deg, ${theme.accent_color}, ${theme.accent_color_2})` }}>🎤 MY VOICE (15 SEC)</span>
              <div style={{ padding: '1rem', paddingTop: '2rem' }}>
                <div className="myspace-music-player">
                  {profile.voice_memo_path ? (
                    <div className="flex items-center gap-4 p-2">
                      <button
                        data-testid="play-voice-btn"
                        onClick={() => isPlaying ? stopAudio() : playAudio(profile.voice_memo_path)}
                        style={{ background: theme.accent_color }}
                        className="text-white px-4 py-2 font-terminal"
                      >
                        {isPlaying ? "■ STOP" : "▶ PLAY"}
                      </button>
                      <div className="flex-1 h-2 bg-gray-700 rounded">
                        <div className={`h-full rounded ${isPlaying ? 'animate-pulse' : ''}`} style={{width: isPlaying ? '100%' : '0%', background: `linear-gradient(90deg, ${theme.accent_color}, ${theme.accent_color_2})`}}></div>
                      </div>
                      <span style={{ color: theme.accent_color_2 }} className="font-terminal">0:15</span>
                    </div>
                  ) : isOwnProfile ? (
                    <div className="p-2">
                      {isRecording ? (
                        <div className="flex items-center gap-4">
                          <div className="flex items-center gap-2" style={{ color: theme.accent_color }}>
                            <div className="w-3 h-3 rounded-full animate-pulse" style={{ background: theme.accent_color }}></div>
                            <span className="font-terminal">{recordingTime}s / 15s</span>
                          </div>
                          <button onClick={stopRecording} style={{ background: theme.accent_color }} className="text-white px-4 py-2 font-terminal">
                            ■ STOP
                          </button>
                        </div>
                      ) : audioBlob ? (
                        <div className="flex items-center gap-2">
                          <button onClick={() => { const url = URL.createObjectURL(audioBlob); new Audio(url).play(); }} style={{ background: theme.accent_color_2 }} className="text-white px-3 py-1 font-terminal text-sm">
                            ▶ PREVIEW
                          </button>
                          <button onClick={saveVoiceMemo} className="bg-green-500 text-white px-3 py-1 font-terminal text-sm">
                            ✓ SAVE
                          </button>
                          <button onClick={() => setAudioBlob(null)} className="bg-gray-500 text-white px-3 py-1 font-terminal text-sm">
                            ✗
                          </button>
                        </div>
                      ) : (
                        <button data-testid="record-voice-btn" onClick={startRecording} style={{ background: theme.accent_color }} className="text-white px-4 py-2 font-terminal">
                          🎤 RECORD VOICE MEMO
                        </button>
                      )}
                    </div>
                  ) : (
                    <p className="text-gray-400 font-terminal p-2">No voice memo yet...</p>
                  )}
                </div>
              </div>
            </div>

            {/* Spotify / Music */}
            <div style={{ background: theme.section_bg, border: '3px solid #000', marginBottom: '1rem', position: 'relative' }}>
              <span className="myspace-section-title" style={{ background: `linear-gradient(90deg, ${theme.accent_color}, ${theme.accent_color_2})` }}>🎵 MY SONG</span>
              <div style={{ padding: '1rem', paddingTop: '2rem' }}>
                {profile.spotify_url ? (
                  profile.spotify_url.includes("spotify.com") ? (
                    <iframe
                      src={profile.spotify_url.replace("open.spotify.com", "open.spotify.com/embed").split("?")[0]}
                      width="100%"
                      height="152"
                      frameBorder="0"
                      allow="encrypted-media"
                      className="rounded"
                    ></iframe>
                  ) : (
                    <a href={profile.spotify_url} target="_blank" rel="noopener noreferrer" className="myspace-link" style={{ color: theme.accent_color }}>
                      🔗 Open Song Link
                    </a>
                  )
                ) : (
                  <p className="font-terminal text-gray-500">
                    {isOwnProfile ? "Add your favorite song in Edit Profile!" : "No song added yet"}
                  </p>
                )}
              </div>
            </div>

            {/* Senior Quote */}
            <div style={{ background: theme.section_bg, border: '3px solid #000', marginBottom: '1rem', position: 'relative' }}>
              <span className="myspace-section-title" style={{ background: `linear-gradient(90deg, ${theme.accent_color}, ${theme.accent_color_2})` }}>📜 SENIOR QUOTE</span>
              <div style={{ padding: '1rem', paddingTop: '2rem' }}>
                {seniorQuotes.length > 0 ? (
                  seniorQuotes.map((sq) => (
                    <div key={sq.quote_id} className="p-4 border-2 border-dashed" style={{ background: `linear-gradient(135deg, ${theme.accent_color}20, ${theme.accent_color_2}20)`, borderColor: theme.accent_color }}>
                      <blockquote className="font-body italic text-lg text-center">
                        "{sq.quote}"
                      </blockquote>
                      <p className="font-terminal text-sm text-center mt-2" style={{ color: theme.accent_color }}>— {sq.class_name}</p>
                    </div>
                  ))
                ) : (
                  <div className="text-center py-4">
                    <p className="font-terminal text-gray-500">
                      {isOwnProfile ? "✎ You haven't added a senior quote yet!" : `${profileUser.name} hasn't added a senior quote yet`}
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* About Me - MySpace Interests Table */}
            <div style={{ background: theme.section_bg, border: '3px solid #000', marginBottom: '1rem', position: 'relative' }}>
              <span className="myspace-section-title" style={{ background: `linear-gradient(90deg, ${theme.accent_color}, ${theme.accent_color_2})` }}>✿ {profileUser.name?.split(' ')[0]?.toUpperCase()}'S INTERESTS ✿</span>
              <div style={{ padding: 0 }}>
                <table className="myspace-interests-table">
                  <tbody>
                    {PROFILE_QUESTIONS.map((q) => (
                      <tr key={q.key}>
                        <td style={{ background: `${theme.accent_color}15` }}>{q.icon} {q.label.split(' ').slice(0, 2).join(' ')}</td>
                        <td>
                          {profile[q.key] || (
                            <span className="text-gray-400 italic">
                              {isOwnProfile ? "Not answered" : "—"}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Stats */}
            <div style={{ background: theme.section_bg, border: '3px solid #000', marginBottom: '1rem', position: 'relative' }}>
              <span className="myspace-section-title" style={{ background: `linear-gradient(90deg, ${theme.accent_color}, ${theme.accent_color_2})` }}>📊 PROFILE VIEWS</span>
              <div style={{ padding: '1rem', paddingTop: '2rem' }}>
                <div className="myspace-stats">
                  <div className="myspace-stat">
                    <div style={{ color: theme.accent_color }} className="text-2xl font-terminal">{Math.floor(Math.random() * 9999)}</div>
                    <div>Profile Views</div>
                  </div>
                  <div className="myspace-stat">
                    <div style={{ color: theme.accent_color }} className="text-2xl font-terminal">{profileData?.shared_classes?.length || 0}</div>
                    <div>Classes</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="text-center py-6 font-terminal text-sm" style={{ color: theme.text_color }}>
          ★彡 Thanks for visiting {profileUser.name}'s profile! 彡★
        </div>
      </div>

      {/* Edit Profile Modal */}
      <EditProfileModal
        open={showEditModal}
        onClose={() => setShowEditModal(false)}
        currentProfile={profile}
        onSaved={(updatedProfile) => {
          setProfileData({ ...profileData, profile: updatedProfile });
          setShowEditModal(false);
        }}
      />
    </div>
  );
}

// ================== EDIT PROFILE MODAL ==================
function EditProfileModal({ open, onClose, currentProfile, onSaved }) {
  const { token } = useAuth();
  const [formData, setFormData] = useState({
    spotify_url: currentProfile?.spotify_url || "",
    instagram: currentProfile?.instagram || "",
    twitter: currentProfile?.twitter || "",
    tiktok: currentProfile?.tiktok || "",
    snapchat: currentProfile?.snapchat || "",
    linkedin: currentProfile?.linkedin || "",
    favorite_movie: currentProfile?.favorite_movie || "",
    ten_year_vision: currentProfile?.ten_year_vision || "",
    future_self_message: currentProfile?.future_self_message || "",
    favorite_memory: currentProfile?.favorite_memory || "",
    dream_job: currentProfile?.dream_job || "",
    life_motto: currentProfile?.life_motto || "",
    biggest_achievement: currentProfile?.biggest_achievement || "",
    advice_to_freshmen: currentProfile?.advice_to_freshmen || "",
    bucket_list_item: currentProfile?.bucket_list_item || "",
    song_of_my_life: currentProfile?.song_of_my_life || "",
    mood: currentProfile?.mood || "",
    theme_preset: currentProfile?.theme_preset || "default"
  });
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (currentProfile) {
      setFormData({
        spotify_url: currentProfile.spotify_url || "",
        instagram: currentProfile.instagram || "",
        twitter: currentProfile.twitter || "",
        tiktok: currentProfile.tiktok || "",
        snapchat: currentProfile.snapchat || "",
        linkedin: currentProfile.linkedin || "",
        favorite_movie: currentProfile.favorite_movie || "",
        ten_year_vision: currentProfile.ten_year_vision || "",
        future_self_message: currentProfile.future_self_message || "",
        favorite_memory: currentProfile.favorite_memory || "",
        dream_job: currentProfile.dream_job || "",
        life_motto: currentProfile.life_motto || "",
        biggest_achievement: currentProfile.biggest_achievement || "",
        advice_to_freshmen: currentProfile.advice_to_freshmen || "",
        bucket_list_item: currentProfile.bucket_list_item || "",
        song_of_my_life: currentProfile.song_of_my_life || "",
        mood: currentProfile.mood || "",
        theme_preset: currentProfile.theme_preset || "default"
      });
    }
  }, [currentProfile]);

  const handleChange = (key, value) => {
    setFormData(prev => ({ ...prev, [key]: value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsSaving(true);

    try {
      const response = await api.put("/profiles/me", formData, {
        headers: { Authorization: `Bearer ${token}` }
      });
      toast.success("Profile updated!");
      onSaved(response.data);
    } catch (error) {
      toast.error("Failed to update profile");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="bg-[var(--paper)] border-2 border-[var(--ink)] max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-typewriter text-2xl">Edit Profile</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Theme Selection */}
          <div>
            <h3 className="font-terminal text-lg mb-3">🎨 PROFILE THEME</h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {Object.entries(THEME_PRESETS).map(([key, theme]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleChange("theme_preset", key)}
                  className={`p-3 border-2 rounded transition-all ${
                    formData.theme_preset === key 
                      ? 'border-black ring-2 ring-offset-2 ring-black' 
                      : 'border-gray-300 hover:border-gray-500'
                  }`}
                  style={{
                    background: `linear-gradient(135deg, ${theme.bg_color_1}, ${theme.bg_color_2})`
                  }}
                >
                  <div 
                    className="w-full h-6 rounded mb-2"
                    style={{ background: `linear-gradient(90deg, ${theme.accent_color}, ${theme.accent_color_2})` }}
                  ></div>
                  <p className="font-terminal text-xs" style={{ color: theme.text_color }}>
                    {theme.name}
                  </p>
                </button>
              ))}
            </div>
          </div>

          {/* Social Links */}
          <div>
            <h3 className="font-terminal text-lg mb-3">SOCIAL LINKS</h3>
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <Label className="font-terminal text-sm">INSTAGRAM USERNAME:</Label>
                <Input
                  value={formData.instagram}
                  onChange={(e) => handleChange("instagram", e.target.value)}
                  className="guestbook-input mt-1"
                  placeholder="username"
                />
              </div>
              <div>
                <Label className="font-terminal text-sm">TWITTER/X USERNAME:</Label>
                <Input
                  value={formData.twitter}
                  onChange={(e) => handleChange("twitter", e.target.value)}
                  className="guestbook-input mt-1"
                  placeholder="username"
                />
              </div>
              <div>
                <Label className="font-terminal text-sm">TIKTOK USERNAME:</Label>
                <Input
                  value={formData.tiktok}
                  onChange={(e) => handleChange("tiktok", e.target.value)}
                  className="guestbook-input mt-1"
                  placeholder="username"
                />
              </div>
              <div>
                <Label className="font-terminal text-sm">SNAPCHAT:</Label>
                <Input
                  value={formData.snapchat}
                  onChange={(e) => handleChange("snapchat", e.target.value)}
                  className="guestbook-input mt-1"
                  placeholder="username"
                />
              </div>
              <div>
                <Label className="font-terminal text-sm">LINKEDIN:</Label>
                <Input
                  value={formData.linkedin}
                  onChange={(e) => handleChange("linkedin", e.target.value)}
                  className="guestbook-input mt-1"
                  placeholder="username"
                />
              </div>
            </div>
          </div>

          {/* Spotify */}
          <div>
            <h3 className="font-terminal text-lg mb-3">FAVORITE SONG</h3>
            <Label className="font-terminal text-sm">SPOTIFY SONG LINK:</Label>
            <Input
              value={formData.spotify_url}
              onChange={(e) => handleChange("spotify_url", e.target.value)}
              className="guestbook-input mt-1"
              placeholder="https://open.spotify.com/track/..."
            />
            <p className="font-terminal text-xs text-[var(--faded)] mt-1">
              Paste a Spotify song link to embed it on your profile
            </p>
          </div>

          {/* Profile Questions */}
          <div>
            <h3 className="font-terminal text-lg mb-3">ABOUT ME</h3>
            <div className="space-y-4">
              <div>
                <Label className="font-terminal text-sm">😊 MOOD:</Label>
                <Input
                  value={formData.mood}
                  onChange={(e) => handleChange("mood", e.target.value)}
                  className="guestbook-input mt-1"
                  placeholder="What's your mood?"
                  maxLength={80}
                />
              </div>
              {PROFILE_QUESTIONS.map((q) => (
                <div key={q.key}>
                  <Label className="font-terminal text-sm">{q.icon} {q.label.toUpperCase()}:</Label>
                  {q.key === "future_self_message" || q.key === "ten_year_vision" ? (
                    <Textarea
                      value={formData[q.key]}
                      onChange={(e) => handleChange(q.key, e.target.value)}
                      className="guestbook-input mt-1"
                      placeholder="Your answer..."
                      maxLength={500}
                    />
                  ) : (
                    <Input
                      value={formData[q.key]}
                      onChange={(e) => handleChange(q.key, e.target.value)}
                      className="guestbook-input mt-1"
                      placeholder="Your answer..."
                      maxLength={200}
                    />
                  )}
                </div>
              ))}
            </div>
          </div>

          <button
            type="submit"
            disabled={isSaving}
            className="btn-retro w-full"
          >
            {isSaving ? "SAVING..." : "SAVE PROFILE"}
          </button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ================== APP ROUTER ==================
function AppRouter() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/auth" element={DEMO_MODE ? <Navigate to="/dashboard" replace /> : <AuthPage />} />
      <Route path="/auth/verify" element={DEMO_MODE ? <Navigate to="/dashboard" replace /> : <AuthVerificationPage />} />
      <Route path="/auth/reset" element={DEMO_MODE ? <Navigate to="/dashboard" replace /> : <PasswordResetPage />} />
      <Route path="/dashboard" element={<Dashboard />} />
      <Route path="/class/:class_id" element={<ClassPage />} />
      <Route path="/profile/:user_id" element={<ProfilePage />} />
      <Route path="/board/:user_id" element={<BulletinBoard />} />
    </Routes>
  );
}

// ================== MAIN APP ==================
function App() {
  return (
    <div className="App">
      <BrowserRouter>
        <AuthProvider>
          {DEMO_MODE && (
            <div className="bg-[var(--terminal)] text-white text-center px-3 py-2 font-terminal text-sm tracking-widest">
              GUEST PREVIEW · SAMPLE CONTENT · PROFILE EDITS SAVED IN THIS BROWSER
            </div>
          )}
          <AppRouter />
          <Toaster position="bottom-right" />
        </AuthProvider>
      </BrowserRouter>
    </div>
  );
}

export default App;
