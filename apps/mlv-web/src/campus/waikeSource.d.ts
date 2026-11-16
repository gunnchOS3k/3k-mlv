declare module '@waike/hub' {
  export interface SessionUser { user_id: string; username: string; display_name: string; site_id: string; roles: string[] }
  export interface AuthSession { token: string; user: SessionUser; expires_at: string }
  export interface AssignmentSummary { assignment_id: string; section_id?: string; title: string; week: number | null }
  export interface HubClient {
    login(username: string, password: string, siteId: string): Promise<AuthSession>;
    logout(): Promise<void>;
    me(): Promise<SessionUser>;
    learnerHome(): Promise<Array<{ section_id: string; title: string }>>;
    listSections(): Promise<Array<{ section_id: string; title: string }>>;
    listAssignments(): Promise<AssignmentSummary[]>;
    getAssignment(id: string, sectionId?: string): Promise<any>;
  }
  export function createHttpHubClient(baseUrl: string, getToken: () => string | null, onAuthFailure?: (detail: string) => void): HubClient;
}
declare module '@waike/assessment' {
  import type { ComponentType } from 'react';
  import type { HubClient } from '@waike/hub';
  export const AssessmentWorkspace: ComponentType<{ hub: HubClient; assignmentId?: string | null; sectionId?: string | null; onBack?: () => void }>;
}
declare module '@waike/instructor' {
  import type { ComponentType } from 'react';
  import type { HubClient } from '@waike/hub';
  export const InstructorQueue: ComponentType<{ hub: HubClient; sectionId?: string | null }>;
}
