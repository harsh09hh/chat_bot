import { useCallback, useEffect, useState } from "react";
import { createProject, deleteProject, listProjects, renameProject, type Project } from "../lib/projects";

/** The signed-in user's projects, in creation order. */
export function useProjects() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [maxProjects, setMaxProjects] = useState(20);

  const refresh = useCallback(async () => {
    try {
      const data = await listProjects();
      setProjects(data.projects);
      setMaxProjects(data.maxProjects);
    } catch (err) {
      console.error("Failed to load projects:", err);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const create = useCallback(async (name: string) => {
    const project = await createProject(name);
    setProjects((prev) => [...prev, project]);
    return project;
  }, []);

  const rename = useCallback(async (id: string, name: string) => {
    const project = await renameProject(id, name);
    setProjects((prev) => prev.map((p) => (p.id === id ? project : p)));
  }, []);

  const remove = useCallback(async (id: string) => {
    await deleteProject(id);
    setProjects((prev) => prev.filter((p) => p.id !== id));
  }, []);

  return { projects, maxProjects, create, rename, remove, refresh };
}
