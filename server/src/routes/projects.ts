import { Router } from "express";
import { isValidObjectId } from "mongoose";
import { requireAuth } from "../auth/middleware";
import { Conversation } from "../models/Conversation";
import { Project, publicProject } from "../models/Project";

export const projectsRouter = Router();
projectsRouter.use(requireAuth);

export const MAX_PROJECTS = 20;
export const MAX_PROJECT_NAME_CHARS = 60;

/** A trimmed, non-empty name within the length cap, or null. */
function cleanName(value: unknown): string | null {
  const name = typeof value === "string" ? value.trim() : "";
  return name && name.length <= MAX_PROJECT_NAME_CHARS ? name : null;
}

/** The signed-in user's projects, oldest first so the sidebar order is stable. */
projectsRouter.get("/", async (req, res) => {
  const projects = await Project.find({ user: req.userId }).sort({ createdAt: 1 }).lean();
  res.json({ projects: projects.map(publicProject), maxProjects: MAX_PROJECTS });
});

projectsRouter.post("/", async (req, res) => {
  const name = cleanName((req.body ?? {}).name);
  if (!name) {
    res.status(400).json({ error: `Project name must be 1-${MAX_PROJECT_NAME_CHARS} characters`, code: "bad_name" });
    return;
  }
  const count = await Project.countDocuments({ user: req.userId });
  if (count >= MAX_PROJECTS) {
    res.status(409).json({ error: `You can have up to ${MAX_PROJECTS} projects`, code: "project_limit" });
    return;
  }
  const project = await Project.create({ user: req.userId, name });
  res.status(201).json({ project: publicProject(project.toObject()) });
});

projectsRouter.patch("/:id", async (req, res) => {
  const { id } = req.params;
  const name = cleanName((req.body ?? {}).name);
  if (!name) {
    res.status(400).json({ error: `Project name must be 1-${MAX_PROJECT_NAME_CHARS} characters`, code: "bad_name" });
    return;
  }
  const project = isValidObjectId(id)
    ? await Project.findOneAndUpdate({ _id: id, user: req.userId }, { $set: { name } }, { returnDocument: "after" }).lean()
    : null;
  if (!project) {
    res.status(404).json({ error: "Project not found", code: "not_found" });
    return;
  }
  res.json({ project: publicProject(project) });
});

/** Delete a project. Its chats are kept and simply move back to the main list. */
projectsRouter.delete("/:id", async (req, res) => {
  const { id } = req.params;
  const project = isValidObjectId(id) ? await Project.findOne({ _id: id, user: req.userId }).lean() : null;
  if (!project) {
    res.status(404).json({ error: "Project not found", code: "not_found" });
    return;
  }
  await Conversation.updateMany(
    { user: req.userId, project: project._id },
    { $set: { project: null } },
    { timestamps: false },
  );
  await Project.deleteOne({ _id: project._id });
  res.status(204).end();
});
