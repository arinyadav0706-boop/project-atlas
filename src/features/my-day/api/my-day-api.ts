import { apiRequest } from "@/shared/lib/api-client";
import type {
  MyDayDto,
  MyDayIssueStateDto,
  MyDayTickResultDto,
} from "@/features/my-day/types/my-day.types";

// The browser's calls to /api/my-day (40_my_day §API). `day` is the date the
// panel shows, so a write from a page left open overnight is refused (BR-3);
// the issue page's button sends "today" and always means the current day.

const base = (day: string) => `/api/my-day/${encodeURIComponent(day)}`;

export const myDayApi = {
  get: (day: string) => apiRequest<MyDayDto>(base(day)),
  issueState: (day: string, issueId: string) =>
    apiRequest<MyDayIssueStateDto>(`${base(day)}/issues/${encodeURIComponent(issueId)}`),
  add: (day: string, issueId: string) =>
    apiRequest<MyDayDto>(`${base(day)}/items`, { method: "POST", body: { issueId } }),
  reorder: (day: string, itemIds: string[]) =>
    apiRequest<MyDayDto>(`${base(day)}/order`, { method: "PUT", body: { itemIds } }),
  tick: (day: string, itemId: string, done: boolean) =>
    apiRequest<MyDayTickResultDto>(`${base(day)}/items/${encodeURIComponent(itemId)}`, {
      method: "PATCH",
      body: { done },
    }),
  remove: (day: string, itemId: string) =>
    apiRequest<MyDayDto>(`${base(day)}/items/${encodeURIComponent(itemId)}`, { method: "DELETE" }),
  carryOver: (day: string, issueIds?: string[]) =>
    apiRequest<MyDayDto>(`${base(day)}/carry-over`, {
      method: "POST",
      body: issueIds ? { issueIds } : {},
    }),
};
