import React, { createContext, useContext, useEffect, useState } from "react";
import { Routes, Route, Link } from "react-router-dom";
import { Check, BookOpen, ArrowRight, ShieldCheck } from "lucide-react";
import { api, post } from "./api";
import { Spinner, ErrorBox } from "./components";
import Classroom from "./Classroom";
import StudyShell from "./screens/StudyShell";
import Onboarding from "./experience/Onboarding";
import TourProvider from "./experience/TourProvider";
import useExperience from "./experience/useExperience";
import { translate } from "./experience/i18n";
import Brand from "./brand/Brand";
const Context = createContext(null);
export const useApp = () => useContext(Context);
export default function App() {
  const [user, setUser] = useState(undefined),
    [catalog, setCatalog] = useState(null),
    [config, setConfig] = useState({}),
    [error, setError] = useState(""),
    [toast, setToast] = useState("");
  const experienceState = useExperience(user, setUser),
    experience = experienceState.experience;
  useEffect(() => {
    Promise.all([api("/me"), api("/config")])
      .then(([m, c]) => {
        setUser(m.user);
        setConfig(c);
      })
      .catch((e) => setError(e.message));
  }, []);
  useEffect(() => {
    setCatalog(null);
    if (!user) return;
    let active = true;
    api("/catalog")
      .then((c) => active && setCatalog(c))
      .catch((e) => active && setError(e.message));
    return () => {
      active = false;
    };
  }, [user?.id]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 5000);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    document.documentElement.lang = experience?.locale || "en";
  }, [experience?.locale]);
  if (error || (user && !experience && experienceState.error))
    return (
      <div className="loading">
        <ErrorBox error={error || experienceState.error} />
        <button className="primary" onClick={() => location.reload()}>
          Try again
        </button>
      </div>
    );
  if (user === undefined || (user && (!catalog || !experience)))
    return <Spinner />;
  const value = {
    user,
    setUser,
    catalog,
    config,
    notify: setToast,
    experience,
    experienceState,
    t: (key) => translate(experience?.locale || "en", key),
  };
  return (
    <Context.Provider value={value}>
      {!user ? (
        <Login />
      ) : experience.setup_status !== "completed" ? (
        <Onboarding
          key={user.id}
          user={user}
          catalog={catalog}
          experience={experience}
          save={experienceState.save}
        />
      ) : (
        <TourProvider key={user.id} state={experienceState}>
          <Routes>
            <Route path="/live-class/:id" element={<Classroom />} />
            <Route path="/*" element={<StudyShell />} />
          </Routes>
        </TourProvider>
      )}
      {toast && (
        <div className="toast" role="status">
          <Check size={18} />
          {toast}
        </div>
      )}
    </Context.Provider>
  );
}
function Login() {
  const { setUser, config } = useApp();
  const [email, setEmail] = useState(""),
    [code, setCode] = useState(""),
    [sent, setSent] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [delivery, setDelivery] = useState(""),
    [count, setCount] = useState(0);
  useEffect(() => {
    if (count > 0) {
      const t = setTimeout(() => setCount(count - 1), 1000);
      return () => clearTimeout(t);
    }
  }, [count]);
  async function send(e) {
    e?.preventDefault();
    setBusy(true);
    setError("");
    try {
      const r = await post("/auth/request", { email });
      setSent(true);
      setDelivery(r.delivery);
      setCount(60);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function verify(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const r = await post("/auth/verify", { email, code });
      setUser(r.user);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="antra-login">
      <section className="login-introduction">
        <Link to="/" className="antra-brand">
          <Brand />
        </Link>
        <div className="login-editorial">
          <span className="eyebrow">A LITTLE CLEARER. A LITTLE FURTHER.</span>
          <h1>
            Big ideas.
            <br />
            Small steps.
            <br />
            <em>Your pace.</em>
          </h1>
          <p>
            Your Maharashtra Board chapters, explained with care. Ask questions,
            see the idea, and keep going when it clicks.
          </p>
          <div className="login-subject-strip">
            <span>Mathematics</span>
            <span>Science</span>
            <span>Languages</span>
          </div>
        </div>
        <div className="login-curriculum">
          <BookOpen size={20} />
          <div>
            <strong>Official textbooks. Your language.</strong>
            <span>Maharashtra Board · Standard 9 · English medium</span>
          </div>
        </div>
      </section>
      <section className="antra-signin">
        {config.authMode === "invite-password" ? (
          <PilotSignIn setUser={setUser} />
        ) : (
          <div className="login-form-inner">
            <span className="eyebrow">YOUR STUDY SPACE IS WAITING</span>
            <h2>{sent ? "Check your inbox." : "Hello, curious mind."}</h2>
            <p>
              {sent
                ? "One small step and you’re in."
                : "Sign in or create your account with your email."}
            </p>
            <form onSubmit={sent ? verify : send}>
              {sent ? (
                <>
                  <p>
                    Enter the 6-digit code for <strong>{email}</strong>
                  </p>
                  <label className="field">
                    Verification code
                    <input
                      autoFocus
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      value={code}
                      maxLength={6}
                      onChange={(e) =>
                        setCode(e.target.value.replace(/\D/g, ""))
                      }
                      required
                      pattern="[0-9]{6}"
                      className="otp"
                    />
                  </label>
                </>
              ) : (
                <label className="field">
                  Email address
                  <input
                    type="email"
                    autoComplete="email"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </label>
              )}
              <ErrorBox error={error} />
              <button className="primary full" disabled={busy}>
                {busy ? "Please wait…" : sent ? "Verify" : "Continue"}
                <ArrowRight size={18} />
              </button>
              {sent && (
                <div className="signin-resend">
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => {
                      setSent(false);
                      setCode("");
                      setError("");
                    }}
                  >
                    Change email
                  </button>
                  <button
                    type="button"
                    className="text-button"
                    disabled={count > 0 || busy}
                    onClick={send}
                  >
                    {count ? `Resend in ${count}s` : "Resend code"}
                  </button>
                </div>
              )}
              {delivery === "server-terminal" && (
                <p className="notice">
                  Local email delivery is off. Your real one-time code is in the
                  running server terminal.
                </p>
              )}
            </form>
            <p className="signin-privacy">
              <ShieldCheck size={17} />A secure sign-in code. No password to
              remember.
            </p>
            <div className="signin-language-note">
              <span>English</span>
              <i /> हिन्दी <i /> मराठी{" "}
              <p>Learn in a language that feels like you.</p>
            </div>
          </div>
        )}
        <footer>AntraAI · Made for the way you understand.</footer>
      </section>
    </main>
  );
}

function PilotSignIn({ setUser }) {
  const [token, setToken] = useState(
    () => new URLSearchParams(location.hash.slice(1)).get("invite") || "",
  );
  const [activate, setActivate] = useState(!!token),
    [username, setUsername] = useState(""),
    [password, setPassword] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await post(
        activate ? "/auth/activate" : "/auth/login",
        activate ? { token: token.trim(), password } : { username, password },
      );
      if (activate)
        history.replaceState(null, "", location.pathname + location.search);
      setPassword("");
      setToken("");
      setUser(result.user);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="login-form-inner">
      <span className="eyebrow">YOUR STUDY SPACE IS WAITING</span>
      <h2>{activate ? "Make yourself at home." : "Welcome back."}</h2>
      <p>
        {activate
          ? "Use your invitation and choose a password to begin."
          : "Sign in with the username your teacher shared."}
      </p>
      <form onSubmit={submit}>
        {activate ? (
          <label className="field">
            Invitation code
            <input
              value={token}
              onChange={(e) => setToken(e.target.value)}
              autoComplete="off"
              required
              minLength={43}
              maxLength={43}
            />
          </label>
        ) : (
          <label className="field">
            Username
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              required
              maxLength={40}
            />
          </label>
        )}
        <label className="field">
          {activate ? "Choose a password" : "Password"}
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={activate ? "new-password" : "current-password"}
            minLength={activate ? 10 : 1}
            maxLength={128}
            required
          />
        </label>
        {activate && (
          <p>Use at least 10 characters. Keep your password private.</p>
        )}
        <ErrorBox error={error} />
        <button className="primary full" disabled={busy}>
          {busy ? "Please wait…" : activate ? "Activate my account" : "Sign in"}
          <ArrowRight size={18} />
        </button>
        <button
          type="button"
          className="text-button"
          onClick={() => {
            setActivate(!activate);
            setPassword("");
            setError("");
          }}
        >
          {activate ? "I already have an account" : "I have an invitation"}
        </button>
      </form>
      <p className="signin-privacy">
        <ShieldCheck size={17} />
        Ask your teacher for an invitation or password reset.
      </p>
    </div>
  );
}
