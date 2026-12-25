export default interface Article {
    id: string;
    genre: string | null;
    category: string | null;
    source: string;
    author: string | null;
    title: string;
    description: string;
    url: string;
    url_to_image: string;
    published_at: string;
    content?: string;
    saved: number;
    source_domain?: string | null;
    read_at?: string | null;
    cached_at?: string | null;
    cluster_id?: string | null;
    source_count?: number | null;
    story_sources?: StoryPublisher[] | string | null;
}

export type StoryPublisher = { source: string; source_domain: string | null };
