import { z } from "zod";
import { PROJECT_ISSUE_SORTS } from "@/features/issues/types/issue-sort.types";

export const projectIssueSort = z.enum(PROJECT_ISSUE_SORTS);
