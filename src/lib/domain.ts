export function extractDomain(url: string | null | undefined): string | null {
    if (!url) return null;

    const match = /^https?:\/\/([^/?#]+)/i.exec(url.trim());
    if (!match) return null;

    return match[1].toLowerCase().replace(/^www\./, '') || null;
}

export function domainForArticle(article: {
    source_domain?: string | null;
    url?: string | null;
}): string | null {
    return article.source_domain ?? extractDomain(article.url);
}
