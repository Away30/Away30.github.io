import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

// 新文章：在 src/content/posts/ 里加一个 .md 文件，填好下面这些字段即可。
const posts = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/posts' }),
  schema: z.object({
    title: z.string(),
    date: z.coerce.date(),
    updated: z.coerce.date().optional(),
    category: z.string(),
    tags: z.array(z.string()).default([]),
    url: z.string().startsWith('/').endsWith('/'),
    layout: z.enum(['post', 'lyrics', 'films']).default('post'),
  }),
});

export const collections = { posts };
