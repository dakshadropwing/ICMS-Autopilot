/**
 * Blog post CRUD — public reads (Redis-cached on the backend) and admin
 * management.
 */
import type { BlogPost, BlogPostCreate, BlogPostUpdate } from './types';
export declare const blogApi: {
    list: (params?: {
        category?: string;
        search?: string;
        limit?: number;
        skip?: number;
    }) => Promise<BlogPost[]>;
    get: (slug: string) => Promise<BlogPost>;
    adminList: (params?: {
        search?: string;
    }) => Promise<BlogPost[]>;
    adminCreate: (data: BlogPostCreate) => Promise<BlogPost>;
    adminUpdate: (id: number, data: BlogPostUpdate) => Promise<BlogPost>;
    adminDelete: (id: number) => Promise<void>;
};
//# sourceMappingURL=blog.d.ts.map