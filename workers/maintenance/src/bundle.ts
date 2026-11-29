// Project configs and shared pages bundled into the Worker at build time (SDD 4.4.1).
// Add one import and one entry per project folder under ../projects/.

import en from "../pages/en.html";
import kr from "../pages/kr.html";
import kibotosBlog from "../projects/kibotos-blog/config.json";
import { buildProjects } from "./projects.ts";

export const projects = buildProjects({ "kibotos-blog": kibotosBlog }, { en, kr });
