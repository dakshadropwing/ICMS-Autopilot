import React from 'react';
export interface MaintenanceNoticeProps {
    /** Optional second action, e.g. super-admin's maintenance controls. */
    recoveryHref?: string;
    recoveryLabel?: string;
}
/**
 * Full-screen maintenance state. Mount once in an app's root layout: it appears when any API call returns a
 * maintenance 503, shows the server's message and expected end time, offers "Try again", retries by itself
 * after the server's retry hint, and disappears as soon as an API call succeeds again.
 */
export declare function MaintenanceNotice({ recoveryHref, recoveryLabel }: MaintenanceNoticeProps): React.JSX.Element;
//# sourceMappingURL=MaintenanceNotice.d.ts.map