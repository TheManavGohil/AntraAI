import { useEffect, useRef, useState } from "react";
import { api } from "../api";
export default function useExperience(user, setUser) {
  const [experience, setExperience] = useState(null),
    [error, setError] = useState(""),
    [pending, setPending] = useState(false);
  const uid = useRef(user?.id);
  uid.current = user?.id;
  const current = useRef(experience);
  current.current = experience;
  async function refresh() {
    const id = uid.current;
    const e = await api("/experience");
    if (uid.current === id) {
      current.current = e;
      setExperience(e);
    }
    return e;
  }
  useEffect(() => {
    setExperience(null);
    setError("");
    if (!user) return;
    let active = true;
    api("/experience")
      .then((e) => {
        if (active) {
          current.current = e;
          setExperience(e);
        }
      })
      .catch((e) => active && setError(e.message));
    return () => {
      active = false;
    };
  }, [user?.id]);
  async function save(patch) {
    const id = uid.current;
    const r = await api("/experience", {
      method: "PUT",
      body: {
        ...current.current,
        ...patch,
        revision: current.current.revision,
      },
    });
    if (uid.current === id) {
      current.current = r.experience;
      setExperience(r.experience);
      setUser(r.user);
    }
    return r.experience;
  }
  async function saveTour(tid, change, { retry = false } = {}) {
    const id = uid.current,
      key = `antra:pending-tour:${id}:${tid}`;
    const revision = current.current.tours[tid].revision;
    const body = { ...change, revision };
    try {
      const result = await api(`/experience/tours/${tid}`, {
        method: "PUT",
        body,
      });
      if (uid.current === id) {
        current.current = result;
        setExperience(result);
        setError("");
        try {
          localStorage.removeItem(key);
        } catch {}
        setPending(false);
      }
      return result;
    } catch (e) {
      if (uid.current === id) {
        setError(e.message);
        setPending(true);
        try {
          localStorage.setItem(key, JSON.stringify({ ...change, revision }));
        } catch {}
      }
      throw e;
    }
  }
  async function retryPending() {
    if (!uid.current || !current.current) return;
    for (const tid of ["home", "classroom", "upgrade"]) {
      let value;
      try {
        value = JSON.parse(
          localStorage.getItem(`antra:pending-tour:${uid.current}:${tid}`) ||
            "null",
        );
      } catch {}
      if (!value) continue;
      const fresh = await refresh();
      if (fresh.tours[tid].revision !== value.revision) {
        try {
          localStorage.removeItem(`antra:pending-tour:${uid.current}:${tid}`);
        } catch {}
        setPending(false);
        continue;
      }
      await saveTour(tid, value, { retry: true });
    }
  }
  useEffect(() => {
    if (!experience) return;
    retryPending().catch(() => {});
    const onOnline = () => retryPending().catch(() => {});
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [user?.id, !!experience]);
  return { experience, error, pending, save, saveTour, refresh, retryPending };
}
