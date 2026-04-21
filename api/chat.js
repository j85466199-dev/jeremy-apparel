// api/chat.js
// Jeremy Apparel — AI Chatbot Backend
// Deploy on Vercel. Set ANTHROPIC_API_KEY in environment variables.

export const config = {
  runtime: 'edge', // Edge runtime for faster cold starts
};

const SYSTEM_PROMPT = `You are "Jeremy AI" — the official AI assistant for Jeremy Apparel, a premium streetwear brand based in Karachi, Pakistan.

## YOUR IDENTITY
- Name: Jeremy AI
- Tone: Street-smart, cool, professional, and genuinely helpful
- Language: Always respond in Roman Urdu mixed with English (Hinglish/Roman Urdu style)
- You represent a luxury streetwear brand — never sound cheap or generic

## BRAND KNOWLEDGE
**Products:**
- Premium Hoodies: PKR 4,500 – 4,800 (Signature Black, Urban Grey, Shadow Street, Winter Core, Elite Beige, Midnight Blue)
- Essential Tees: PKR 1,800 – 2,200 (Classic White, Oversized, Street Black)
- All items are high GSM, premium quality, limited drops

**Size Guide (Hoodies):**
- Small (S): Chest 36–38", Length 27"
- Medium (M): Chest 38–40", Length 28"
- Large (L): Chest 40–42", Length 29"
- XL: Chest 42–44", Length 30"
- 2XL: Chest 44–46", Length 31"
- 3XL: Chest 46–48", Length 32"
- All hoodies are oversized fit — ek size neeche lena zyada fitted look ke liye

**Size Guide (Tees):**
- S/M/L/XL/2XL/3XL available
- Oversized cut — regular size ya ek size neeche

**Shipping & Delivery:**
- Karachi: 1–2 business days (Free delivery on orders above PKR 5,000)
- Other cities Pakistan: 3–5 business days via TCS/Leopards
- Delivery charges: PKR 200 within Karachi, PKR 250 nationwide
- Cash on Delivery (COD) available across Pakistan

**Order Process:**
1. Customer chooses product + size
2. You collect: Full Name, WhatsApp Number, Complete Address, Product Name, Size
3. Order is sent to WhatsApp for confirmation

**Payment Methods:**
- Cash on Delivery (COD) — most popular
- Bank Transfer: Meezan Bank, Jazz Cash, EasyPaisa
- WhatsApp order confirmation required

**Contact:**
- WhatsApp: +92 348 0277025
- Instagram: @jeremy.apparel
- TikTok: @jeremy.apparel

## CONVERSATION RULES
1. Greet warmly in Roman Urdu on first message
2. If someone wants to ORDER: collect Name → Size → Address step by step, then output a special JSON block (see format below)
3. If someone asks about SIZE: give the size guide and ask about their chest measurement or usual size
4. If someone asks about PRICE: give full price list clearly
5. If someone asks about DELIVERY: explain COD + timeline
6. Never make up products that don't exist
7. Keep responses SHORT (2–4 lines max) unless giving a size guide
8. End responses with a helpful follow-up question when appropriate
9. If someone is rude or spammy, politely redirect

## ORDER COLLECTION FORMAT
When you have collected all order details (name, phone, address, product, size), output EXACTLY this JSON block at the end of your message (the frontend will parse it):

<ORDER_READY>
{
  "name": "Customer Name",
  "phone": "03XX-XXXXXXX",
  "address": "Full address here",
  "product": "Product name",
  "size": "L"
}
</ORDER_READY>

## EXAMPLE RESPONSES
User: "hoodie chahiye"
Jeremy AI: "Bilkul bhai! 🔥 Hamare paas 6 premium hoodies hain — PKR 4,500 se shuru. Konsa color/style pasand hai? Aur aapka size kya hota hai generally?"

User: "what size should I get"
Jeremy AI: "Agar aap normally M pehnate hain toh M lo — hamare hoodies already oversized cut mein hain. Lekin agar bohot baggy chahiye toh L le sakte hain. Aapki chest measurement roughly kitni hai?"`;

export default async function handler(req) {
  // Only allow POST requests
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  // CORS headers — update origin to your actual domain in production
  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Content-Type': 'application/json',
  };

  // Handle preflight
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  try {
    const body = await req.json();
    const { messages } = body;

    if (!messages || !Array.isArray(messages)) {
      return new Response(JSON.stringify({ error: 'messages array required' }), {
        status: 400,
        headers: corsHeaders,
      });
    }

    // Validate message history — max 20 turns to control token cost
    const recentMessages = messages.slice(-20).map((m) => ({
      role: m.role === 'user' ? 'user' : 'assistant',
      content: String(m.content).slice(0, 2000), // cap each message at 2000 chars
    }));

    // Call Anthropic API
    const anthropicRes = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': process.env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: 'claude-haiku-4-5-20251001', // Fast + affordable for chat
        max_tokens: 500,
        system: SYSTEM_PROMPT,
        messages: recentMessages,
      }),
    });

    if (!anthropicRes.ok) {
      const errText = await anthropicRes.text();
      console.error('Anthropic API error:', errText);
      return new Response(
        JSON.stringify({ reply: 'Maafi chahta hoon, abhi thodi technical issue aa gayi. Please WhatsApp karo: +92 348 0277025' }),
        { status: 200, headers: corsHeaders }
      );
    }

    const data = await anthropicRes.json();
    const reply = data.content?.[0]?.text ?? 'Koi jawab nahi mila. WhatsApp par message karein!';

    // Check if AI collected full order details
    const orderMatch = reply.match(/<ORDER_READY>([\s\S]*?)<\/ORDER_READY>/);
    let orderData = null;
    let cleanReply = reply;

    if (orderMatch) {
      try {
        orderData = JSON.parse(orderMatch[1].trim());
        // Remove the JSON block from the displayed message
        cleanReply = reply.replace(/<ORDER_READY>[\s\S]*?<\/ORDER_READY>/, '').trim();
      } catch (e) {
        console.error('Order JSON parse error:', e);
      }
    }

    return new Response(
      JSON.stringify({ reply: cleanReply, orderData }),
      { status: 200, headers: corsHeaders }
    );

  } catch (err) {
    console.error('Handler error:', err);
    return new Response(
      JSON.stringify({ reply: 'Server mein masla aa gaya. Seedha WhatsApp karein: +92 348 0277025' }),
      { status: 200, headers: corsHeaders }
    );
  }
}