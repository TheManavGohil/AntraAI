import { expect } from "@playwright/test";
export async function login(page, request, email) {
  await page.goto("/");
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.getByLabel("Verification code")).toBeVisible();
  const { code } = await (
    await request.get("/__test/otp", { params: { email } })
  ).json();
  await page.getByLabel("Verification code").fill(code);
  await page.getByRole("button", { name: "Verify", exact: true }).click();
  await expect(page.getByLabel("Preferred name")).toBeVisible();
  const experience = await (await page.request.get("/api/experience")).json();
  await page.request.put("/api/experience", {
    data: { ...experience, setup_status: "completed", grade: 9 },
  });
  for (const tid of ["home", "classroom", "upgrade"])
    await page.request.put(`/api/experience/tours/${tid}`, {
      data: {
        revision: experience.tours[tid].revision,
        status: "skipped",
        step: 0,
      },
    });
  await page.goto("/");
  await expect(
    page.getByRole("heading", {
      name: "Your next little breakthrough.",
      exact: true,
    }),
  ).toBeVisible();
}
export async function createLesson(page) {
  const response = await page.request.post("/api/lessons", {
    data: {
      topic: "Co-ordinate Geometry",
      tutor: "dev",
      language: "English",
      bookId: "mathematics-2-maharashtra-9",
      chapterIndex: 6,
    },
  });
  expect(response.status()).toBe(201);
  return (await response.json()).lesson;
}
export async function installAudioMeter(page) {
  await page.addInitScript(() => {
    const Native = window.AudioContext;
    const state = (window.__audioOutput = {});
    window.AudioContext = class extends Native {
      constructor() {
        super();
        state.context = this;
        state.analyser = this.createAnalyser();
        state.analyser.fftSize = 1024;
      }
      createBufferSource() {
        const source = super.createBufferSource();
        source.connect(state.analyser);
        return source;
      }
    };
    state.level = () => {
      if (!state.analyser) return 0;
      const samples = new Float32Array(1024);
      state.analyser.getFloatTimeDomainData(samples);
      return Math.sqrt(samples.reduce((n, v) => n + v * v, 0) / samples.length);
    };
  });
}
export async function installRecognition(page) {
  await page.addInitScript(() => {
    const state = (window.__microphone = {
      track: {
        enabled: true,
        stopped: false,
        stop() {
          this.stopped = true;
        },
      },
    });
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
      value: async () => ({
        getTracks: () => [state.track],
        getAudioTracks: () => [state.track],
      }),
    });
    window.SpeechRecognition = class {
      start() {
        state.active = this;
      }
      abort() {
        if (state.active === this) state.active = null;
        this.onend?.();
      }
      stop() {
        this.abort();
      }
    };
    state.say = (text) => {
      const r = state.active;
      if (!r) throw new Error("Microphone is not listening");
      state.active = null;
      const item = [{ transcript: text }];
      item.isFinal = true;
      r.onresult({ resultIndex: 0, results: [item] });
      r.onend?.();
    };
  });
}
