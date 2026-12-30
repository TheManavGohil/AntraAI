import React, { useEffect, useState } from "react";
import {
  Link,
  NavLink,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useSearchParams,
} from "react-router-dom";
import {
  Home as HomeIcon,
  BookOpen,
  PencilLine,
  NotebookPen,
  ChartNoAxesCombined,
  Compass,
  ArrowUpRight,
  ArrowRight,
  Headphones,
  Menu,
  X,
} from "lucide-react";
import { useApp } from "../App";
import { api } from "../api";
import { Modal } from "../components";
import Brand from "../brand/Brand";
import SubjectGlyph from "../brand/SubjectGlyph";
import { useTour } from "../experience/TourProvider";
import StudyHome from "./StudyHome";
import Subjects from "./Subjects";
import ChapterHub from "./ChapterHub";
import {
  Books,
  BookDetail,
  Tools,
  ResourcePage,
  Practice,
  Shorts,
  Profile,
} from "../pages";
import { Notebook as Library, Progress as Activity } from "./LearningRecords";
import { Recordings, RecordingPlayer } from "../Recordings";
const destinations = [
  ["/", "home", HomeIcon],
  ["/subjects", "subjects", BookOpen],
  ["/practice", "practice", PencilLine],
  ["/notebook", "notebook", NotebookPen],
  ["/progress", "progress", ChartNoAxesCombined],
];
export default function StudyShell() {
  const { user, t, catalog } = useApp(),
    { pathname } = useLocation(),
    navigate = useNavigate(),
    tour = useTour();
  const [help, setHelp] = useState(false),
    [open, setOpen] = useState(false),
    [latest, setLatest] = useState(null);
  useEffect(() => {
    setOpen(false);
    let active = true;
    api("/dashboard")
      .then(
        (d) =>
          active &&
          setLatest(
            d.lessons.find((l) => l.status === "active" && l.source_book),
          ),
      )
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [pathname]);
  function active(to) {
    if (to === "/") return pathname === "/";
    if (to === "/subjects")
      return /^(\/subjects|\/learn|\/recordings)/.test(pathname);
    if (to === "/practice")
      return /^(\/practice|\/tools|\/shorts)/.test(pathname);
    if (to === "/notebook")
      return /^(\/notebook|\/library|\/resources)/.test(pathname);
    return /^(\/progress|\/activity)/.test(pathname);
  }
  function navigation(mobile = false) {
    return (
      <nav aria-label={mobile ? "Mobile navigation" : "Main navigation"}>
        {destinations.map(([to, key, Icon], i) => (
          <Link
            key={to}
            to={to}
            aria-current={active(to) ? "page" : undefined}
            className={active(to) ? "active" : ""}
            data-tour={key}
          >
            <span className="nav-index">0{i + 1}</span>
            <Icon size={20} />
            <span>{t(key)}</span>
            {active(to) && <span className="nav-active-dot" />}
          </Link>
        ))}
      </nav>
    );
  }
  return (
    <div className="antra-shell">
      <a className="skip-to-content" href="#main-content">
        Skip to content
      </a>
      {open && (
        <button
          className="nav-scrim"
          aria-label="Close navigation"
          onClick={() => setOpen(false)}
        />
      )}
      <aside className={`study-dock ${open ? "is-open" : ""}`}>
        <Link className="antra-brand" to="/" aria-label="AntraAI home">
          <Brand />
        </Link>
        <button
          className="dock-close icon-button"
          onClick={() => setOpen(false)}
          aria-label="Close navigation"
        >
          <X />
        </button>
        <div className="dock-edition">
          <span className="edition-dot" />
          <div>
            <strong>{t("standard")}</strong>
            <span>{t("board")}</span>
          </div>
          <BookOpen size={17} />
        </div>
        <span className="dock-caption">YOUR STUDY SPACE</span>
        {navigation()}
        <div className="dock-subjects">
          <span className="dock-caption">ON YOUR SHELF</span>
          {["Mathematics", "Science", "English"].map((subject) => (
            <Link key={subject} to={`/subjects?subject=${subject}`}>
              <SubjectGlyph subject={subject} />
              <span>{subject}</span>
              <ArrowUpRight size={13} />
            </Link>
          ))}
        </div>
        {latest && (
          <Link className="dock-resume" to={`/live-class/${latest.id}`}>
            <span className="eyebrow">PICK UP WHERE YOU LEFT OFF</span>
            <strong>{latest.topic}</strong>
            <span>
              {latest.subject}
              <ArrowRight size={15} />
            </span>
          </Link>
        )}
        <div className="dock-bottom">
          <button onClick={() => setHelp(true)}>
            <Compass size={19} />
            {t("help")}
          </button>
          <Link className="dock-account" to="/profile/account">
            <span className="user-initial">
              {user.name.slice(0, 1).toUpperCase()}
            </span>
            <div>
              <strong>{user.name}</strong>
              <span>{t("account")}</span>
            </div>
            <ArrowUpRight size={16} />
          </Link>
        </div>
      </aside>
      <main className="study-main" id="main-content" tabIndex={-1}>
        <header className="study-topbar">
          <div>
            <button
              className="tablet-menu icon-button"
              aria-label="Open navigation"
              onClick={() => setOpen(true)}
            >
              <Menu />
            </button>
            <Link className="mobile-brand" to="/">
              <Brand />
            </Link>
            <span className="topbar-context">
              Maharashtra Board <span>/</span> {t("standard")}
            </span>
          </div>
          <div className="topbar-right">
            <span className="medium-label">{t("englishMedium")}</span>
            <button
              className="icon-button"
              aria-label="Help and application tour"
              onClick={() => setHelp(true)}
            >
              <Compass size={20} />
            </button>
            <Link
              className="user-initial"
              to="/profile/account"
              aria-label="My account"
            >
              {user.name.slice(0, 1).toUpperCase()}
            </Link>
          </div>
        </header>
        <div className="study-content">
          <Routes>
            <Route path="/" element={<StudyHome />} />
            <Route path="/subjects" element={<Subjects />} />
            <Route
              path="/subjects/:bookId/chapters/:chapterIndex"
              element={<ChapterHub key={pathname} />}
            />
            <Route path="/learn/ai-tutor" element={<TutorRouteAdapter />} />
            <Route path="/learn/books" element={<Books />} />
            <Route path="/learn/books/:id" element={<BookDetail />} />
            <Route path="/recordings" element={<Recordings />} />
            <Route path="/recordings/:id" element={<RecordingPlayer />} />
            <Route path="/practice" element={<Practice />} />
            <Route path="/tools" element={<Tools />} />
            <Route path="/resources/:id" element={<ResourcePage />} />
            <Route path="/notebook" element={<Library />} />
            <Route
              path="/library"
              element={<Navigate to="/notebook" replace />}
            />
            <Route path="/progress" element={<Activity />} />
            <Route
              path="/activity"
              element={<Navigate to="/progress" replace />}
            />
            <Route path="/shorts" element={<Shorts />} />
            <Route path="/profile/account" element={<Profile />} />
            <Route path="/login" element={<Navigate to="/" replace />} />
            <Route
              path="*"
              element={
                <div className="honest-empty">
                  <h1>This page has moved.</h1>
                  <Link className="primary" to="/subjects">
                    Find a chapter
                    <ArrowRight size={17} />
                  </Link>
                </div>
              }
            />
          </Routes>
        </div>
        <footer className="study-footer">
          <Brand symbol />
          <span>AntraAI · A little clearer. A little further.</span>
          <span>Maharashtra Board · Standard 9</span>
        </footer>
      </main>
      <div className="bottom-navigation">{navigation(true)}</div>
      {help && (
        <Modal
          title="A little help finding your way"
          onClose={() => setHelp(false)}
        >
          <p>
            Your subjects bring textbooks and chapters together. Learn with your
            AI teacher, practise a chapter, and keep useful notes.
          </p>
          <div className="help-options">
            <button
              className="primary"
              onClick={() => {
                setHelp(false);
                navigate("/");
                setTimeout(() => tour.open("home", true), 200);
              }}
            >
              <Compass size={18} />
              {t("replay")}
            </button>
            <Link
              className="outline-button"
              onClick={() => setHelp(false)}
              to="/subjects"
            >
              {t("subjects")}
              <BookOpen size={18} />
            </Link>
            <Link
              className="outline-button"
              onClick={() => setHelp(false)}
              to="/recordings"
            >
              {t("recordings")}
              <Headphones size={18} />
            </Link>
          </div>
          <p className="muted">
            If sound is unavailable, use captions or typed questions. Microphone
            access is optional.
          </p>
        </Modal>
      )}
    </div>
  );
}
function TutorRouteAdapter() {
  const { catalog } = useApp(),
    [params] = useSearchParams();
  const book = catalog.books.find((b) => b.id === params.get("book"));
  const chapter = book?.chapters.indexOf(params.get("topic"));
  if (chapter >= 0)
    return <Navigate replace to={`/subjects/${book.id}/chapters/${chapter}`} />;
  const next = new URLSearchParams();
  if (params.get("subject") || book)
    next.set("subject", params.get("subject") || book.subject);
  if (book) next.set("book", book.id);
  return <Navigate replace to={`/subjects?${next}`} />;
}
