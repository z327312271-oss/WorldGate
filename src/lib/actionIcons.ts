import type { ElementType } from "react";
import {
  DoorOpen,
  Eye,
  Footprints,
  MessageCircle,
  PenLine,
  Search,
  Shield,
  Sword,
} from "lucide-react";

export const actionIconMap: Record<string, ElementType> = {
  DoorOpen,
  Eye,
  MessageCircle,
  PenLine,
  Sword,
  Shield,
  Footprints,
  Search,
};

export const actionIconNames = Object.keys(actionIconMap);
