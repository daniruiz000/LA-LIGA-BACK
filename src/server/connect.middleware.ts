import {
  Request,
  Response,
  NextFunction,
} from "express";

import { mongoConnect } from "../domain/repositories/mongo-repository"

export const connect = async(req: Request, res: Response, next: NextFunction): Promise<void> => {
  if (!await mongoConnect()) {
    res.status(503).json({ message: "Liga temporalmente no disponible" });
    return;
  }
  next();
};
