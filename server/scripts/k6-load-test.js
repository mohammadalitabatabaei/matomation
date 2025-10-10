import http from "k6/http";
import { check, sleep } from "k6";

export const options = {
  vus: 5,
  duration: "30s",
};

export default function () {
  const url = __ENV.API_BASE || "http://localhost:3000/api/v1/health";
  const res = http.get(url);
  check(res, {
    "status is 200": (r) => r.status === 200,
  });
  sleep(1);
}
