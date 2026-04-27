import mongoose, { Document, Schema } from "mongoose";

export interface IPropertyDocument extends Document {
  name: string;
  address: string;
  totalBeds: number;
  occupiedBeds: number;
  caretaker: string;
  caretakerUserIds: mongoose.Types.ObjectId[];
  active: boolean;
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const propertySchema = new Schema<IPropertyDocument>(
  {
    name: { type: String, required: true, trim: true },
    address: { type: String, required: true, trim: true },
    totalBeds: { type: Number, required: true, min: 1 },
    occupiedBeds: { type: Number, default: 0, min: 0 },
    caretaker: { type: String, required: true, trim: true },
    caretakerUserIds: [{ type: Schema.Types.ObjectId, ref: "User" }],
    active: { type: Boolean, default: true },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true }
);

propertySchema.index({ active: 1 });
propertySchema.index({ name: 1 });
propertySchema.index({ createdBy: 1 });
propertySchema.index({ caretakerUserIds: 1 });

export const PropertyModel = mongoose.model<IPropertyDocument>(
  "Property",
  propertySchema
);
