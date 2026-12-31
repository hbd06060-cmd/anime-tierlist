import { askJSON, sameSite } from './_ai.js';

export default async function handler(req, res) {
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });

    if (!sameSite(req)) return res.status(403).json({ error: 'Forbidden' });

    const { title, originalTitle, overview, genres, releaseDate, voteAverage } = req.body;
    
    if (!title) return res.status(400).json({ error: 'Title required' });

    const animeInfo = `
    제목: ${title}
    원제: ${originalTitle || '정보없음'}
    개봉/방영일: ${releaseDate || '정보없음'}
    장르: ${(genres || []).join(', ')}
    평점: ${voteAverage || '정보없음'}
    줄거리: ${overview || '정보없음'}
    `;

    try {
        const data = await askJSON(req, `아래 제공된 애니메이션 정보를 바탕으로 해당 작품의 핵심 매력이나 평가를 나타내는 15자 이내의 아주 짧은 한줄평을 작성해주세요. 반드시 아래 형식의 순수 JSON 객체로만 응답하세요. 마크다운 없이 순수 JSON만 응답하세요.\n\n[작품 정보]\n${animeInfo}\n\n{"shortReview": "15자 이내의 한줄평"}`, { max: 1500, wait: 7000, ok: v => typeof v?.shortReview === 'string' && v.shortReview.trim() });
        return res.status(200).json({ success: true, shortReview: data.shortReview.trim() });
    } catch (e) {
        // 실패했을 때 가짜 한줄평을 저장하지 않는다
        return res.status(502).json({ success: false, error: e.message === 'credit_low' ? 'credit_low' : 'ai_failed' });
    }
}
