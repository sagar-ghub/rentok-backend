declare module "winston";
declare module "multer";
declare module "cloudinary";

declare namespace Express {
  interface Request {
    file?: {
      originalname: string;
      mimetype: string;
      buffer: Buffer;
      size: number;
    };
  }
}
