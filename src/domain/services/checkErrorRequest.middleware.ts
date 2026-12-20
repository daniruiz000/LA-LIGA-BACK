import {
  type Request,
  type Response,
  type ErrorRequestHandler,
  type NextFunction,
} from "express";

export const checkErrorRequest = async (err: ErrorRequestHandler, req: Request, res: Response, next: NextFunction): Promise<void> => {
  console.log("*** INICIO DE ERROR ***");
  console.log(`PETICIÓN FALLIDA: ${req.method} a la url ${req.originalUrl}`);

  console.log("*** FIN DE ERROR ***");

  const errorAsAny: any = err as unknown as any

  if (err?.name === "ValidationError") {
    res.status(400).json({error:"Comprueba el nombre, apellidos (3–22 caracteres), correo y contraseña (mínimo 8 caracteres)."});
  } else if (errorAsAny.errmsg && errorAsAny.errmsg?.indexOf("duplicate key") !== -1) {
    res.status(400).json({ error: "Ya existe un registro con esos datos" });
  } else if (errorAsAny?.code === "ER_NO_DEFAULT_FOR_FIELD") {
    res.status(400).json({ error: errorAsAny?.sqlMessage })
  } else {
    next(err)
  }
};
