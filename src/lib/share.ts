import { Platform, Share } from 'react-native';
import { faArrowUpFromBracket, faShareNodes } from '@fortawesome/free-solid-svg-icons';
import type Article from '@/lib/constants';

export const shareIcon = Platform.OS === 'ios' ? faArrowUpFromBracket : faShareNodes;

export async function shareArticle(article: Pick<Article, 'title' | 'url'>): Promise<void> {
    const url = article.url?.trim();
    if (!url || !/^https?:\/\//i.test(url)) return;
    const title = article.title?.trim();
    try {
        await Share.share(
            Platform.OS === 'ios'
                ? { url }
                : { message: title ? `${title}\n${url}` : url, title },
        );
    } catch (error) {
        console.warn('[share] could not open share sheet:', error);
    }
}
