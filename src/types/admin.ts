import type { Timestamp } from "firebase/firestore";

export type UserRole = "user" | "admin";

export type ReportType = "new_drink" | "discontinued_drink"

export type ReportStatus = "open" | "reviewing" | "done" | "rejected"

export type InquiryStatus = "open" | "done"

export type ReportDoc = {
    type: ReportType;
    brand?: string;
    drinkName?: string;
    title: string;
    message: string;
    createdBy: string;
    createdByNickname?: string;
    isAnonymous?: boolean;
    createdAt: any;
    status: ReportStatus;
    reply?: { text: string; updatedAt: Timestamp };
    adminMemo?: string;
};

export type InquiryDoc ={
    subject: string;
    message: string;
    createdBy: string;
    createdByNickname?: string;
    isAnonymous?: boolean;
    createdAt: any;
    status: InquiryStatus;
    reply?: { text: string; updatedAt: Timestamp };
    adminMemo?: string;
    email: string;
}
