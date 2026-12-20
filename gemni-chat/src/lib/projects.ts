import { http } from "./http";

export interface Project {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectList {
  projects: Project[];
  maxProjects: number;
}

export async function listProjects(signal?: AbortSignal): Promise<ProjectList> {
  const { data } = await http.get<ProjectList>("/api/projects", { signal });
  return data;
}

export async function createProject(name: string): Promise<Project> {
  const { data } = await http.post<{ project: Project }>("/api/projects", { name });
  return data.project;
}

export async function renameProject(id: string, name: string): Promise<Project> {
  const { data } = await http.patch<{ project: Project }>(`/api/projects/${encodeURIComponent(id)}`, { name });
  return data.project;
}

/** Deletes the project only; its chats move back to the main list. */
export async function deleteProject(id: string): Promise<void> {
  await http.delete(`/api/projects/${encodeURIComponent(id)}`);
}
