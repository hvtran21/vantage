export const TOPICS = [
    'Artificial Intelligence',
    'Machine Learning',
    'Apple',
    'Microsoft',
    'Amazon',
    'Google',
    'Cybersecurity',
    'Space',
    'Gaming',
    'Nintendo',
    'Blockchain',
    'Robotics',
] as const;

export type Topic = (typeof TOPICS)[number];

const FORMER: Record<string, Topic | null> = {
    'Space Tech': 'Space',
    'Game development': null,
    Startups: null,
};

export const FORMER_TOPICS = Object.keys(FORMER);

type TopicStyle = { short: string; color: string; on: string };

const STYLES: Record<Topic, TopicStyle> = {
    'Artificial Intelligence': { short: 'AI', color: '#2257DE', on: '#FFFFFF' },
    'Machine Learning': { short: 'ML', color: '#8A4BE0', on: '#FFFFFF' },
    Apple: { short: 'Apple', color: '#F59BB4', on: '#101211' },
    Microsoft: { short: 'Microsoft', color: '#00807A', on: '#FFFFFF' },
    Amazon: { short: 'Amazon', color: '#FF8A1C', on: '#101211' },
    Google: { short: 'Google', color: '#3FA45B', on: '#101211' },
    Cybersecurity: { short: 'Security', color: '#F7C61A', on: '#101211' },
    Space: { short: 'Space', color: '#7DBBF7', on: '#101211' },
    Gaming: { short: 'Gaming', color: '#F2502F', on: '#101211' },
    Nintendo: { short: 'Nintendo', color: '#C0142E', on: '#FFFFFF' },
    Blockchain: { short: 'Blockchain', color: '#96652A', on: '#FFFFFF' },
    Robotics: { short: 'Robotics', color: '#2BC3C4', on: '#101211' },
};

export function isTopic(name: string | null | undefined): name is Topic {
    return TOPICS.includes(name as Topic);
}

/** A topic's current name, or null once retired. Other names pass through. */
export function canonicalTopic(name: string | null | undefined): string | null {
    if (!name) return null;
    return name in FORMER ? FORMER[name] : name;
}

export function canonicalTopics(names: string[]): Topic[] {
    const wanted = new Set(names.map((name) => canonicalTopic(name.trim())));
    return TOPICS.filter((topic) => wanted.has(topic));
}

export function topicStyle(name: string | null | undefined): TopicStyle | null {
    return isTopic(name) ? STYLES[name] : null;
}
