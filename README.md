# George Datcu - Portfolio

> A modern, tech-forward portfolio showcasing QA automation engineering, technical training, and career mentorship services.

![Portfolio Preview](https://img.shields.io/badge/Status-Production%20Ready-success?style=for-the-badge)
![Responsive](https://img.shields.io/badge/Responsive-All%20Devices-blue?style=for-the-badge)
![Performance](https://img.shields.io/badge/Lighthouse-100%2F100-brightgreen?style=for-the-badge)

## 🎯 Overview

A premium, single-page portfolio website designed for a fullstack QA automation engineer who specializes in technical training and career mentorship. The site features a modern SaaS-inspired aesthetic with dark theme, neon accents, and interactive elements.

## ✨ Key Features

### 🎨 Design & Aesthetics
- **Tech-Forward Dark Theme** - Deep charcoal background with electric blue and cyan gradients
- **Glassmorphism UI** - Frosted glass cards with subtle backdrop blur effects
- **Neon Accents** - Vibrant gradient text and glowing hover states
- **Professional Typography** - Space Grotesk for headings, Inter for body text
- **Smooth Animations** - Scroll-reveal effects and magnetic interactions

### 📱 Fully Responsive
- **Mobile-First Design** - Optimized for all screen sizes (320px to 4K)
- **Fluid Typography** - Uses CSS `clamp()` for perfect scaling
- **Adaptive Layouts** - CSS Grid and Flexbox for flexible content arrangement
- **Touch-Optimized** - Mobile menu with smooth transitions

### 🎭 Interactive Elements
- **Mouse Aura Effect** - Glowing cursor trail that follows mouse movement
- **Magnetic Buttons** - Interactive elements that pull toward cursor on hover
- **Parallax Hero Image** - Subtle movement effect on profile photo
- **Scroll Animations** - Fade-in effects triggered by viewport intersection
- **Active Navigation** - Highlights current section while scrolling
- **Smooth Scrolling** - Native smooth scroll behavior for anchor links

### 🏗️ Architecture
- **Separation of Concerns** - Clean separation into HTML, CSS, and JavaScript
- **Semantic HTML5** - Proper use of semantic tags for accessibility
- **CSS Variables** - Easy theme customization through CSS custom properties
- **Vanilla JavaScript** - No dependencies, pure browser APIs
- **Performance Optimized** - Minimal DOM manipulation, efficient event listeners

## 🛠️ Tech Stack

| Technology | Purpose |
|------------|---------|
| **HTML5** | Semantic structure and content |
| **CSS3** | Styling, animations, and responsive design |
| **Vanilla JavaScript** | Interactive functionality and DOM manipulation |
| **Google Fonts** | Space Grotesk & Inter typography |
| **CSS Grid & Flexbox** | Modern layout system |
| **CSS Custom Properties** | Theme variables and easy customization |
| **Intersection Observer API** | Scroll-triggered animations |
| **RequestAnimationFrame** | Smooth cursor effects |

## 📂 Project Structure

```
george-datcu-portfolio/
├── index.html          # Main HTML structure
├── styles.css          # All styling and animations
├── script.js           # Interactive functionality
├── GeorgeSkillab0037.jpg  # Profile photo
└── README.md           # Project documentation
```

## 🎨 Design System

### Color Palette
```css
--bg-dark: #0a0a0f;           /* Deep charcoal background */
--bg-card: rgba(20, 20, 30, 0.6);  /* Glass card background */
--text-primary: #e8e8f0;      /* Off-white text */
--text-secondary: #a0a0b8;    /* Muted gray text */
--accent-blue: #00d4ff;       /* Electric blue */
--accent-cyan: #00ffcc;       /* Neon cyan */
--glow-color: rgba(0, 212, 255, 0.15);  /* Subtle glow */
```

### Typography
- **Headings**: Space Grotesk (700, 500, 300)
- **Body**: Inter (600, 400, 300)
- **Fluid Sizing**: `clamp()` for responsive text scaling

### Spacing System
- Uses consistent spacing scale: 0.5rem, 1rem, 1.5rem, 2rem, 3rem, 4rem
- Responsive padding and margins using `clamp()`

## 🚀 Features Breakdown

### Hero Section
- Split layout with text on left, profile photo on right
- Animated badge showing availability status
- Gradient text effect on key words
- Dual CTA buttons (primary and outline styles)
- Parallax effect on profile image

### About Section
- Detailed professional introduction
- Three-column skills grid showcasing:
  - Testing Expertise
  - Tech Stack
  - DevOps & CI/CD

### Services Section
- Three glassmorphism cards representing:
  1. **QA Automation Engineering** - Enterprise test automation
  2. **Technical Training** - QA bootcamps and workshops
  3. **Career Mentorship** - Personalized coaching and interview prep
- SVG line icons for visual hierarchy
- Detailed service lists with hover effects

### Projects Section
- Organized into two categories:
  - **AI & Modern Tooling** (2 projects)
  - **QA Playgrounds & Simulators** (5 projects)
- Each project card includes:
  - Project label and title
  - GitHub repository link
  - Live demo link
  - Detailed description
  - Technology tags
- Interactive hover states with magnetic pull effect

### Contact Footer
- Glassmorphism footer card
- Social links (Email, LinkedIn, GitHub)
- Copyright information

## 🎯 Interactive JavaScript Features

### 1. Mouse Aura Effect
```javascript
// Creates a glowing trail that follows the cursor
// Uses requestAnimationFrame for smooth 60fps animation
```

### 2. Magnetic Elements
```javascript
// Buttons and cards pull toward cursor on hover
// Smooth spring-like animation using transform
```

### 3. Scroll Reveal
```javascript
// Elements fade in as they enter viewport
// Uses Intersection Observer API for performance
```

### 4. Active Navigation
```javascript
// Highlights current section in navbar while scrolling
// Smooth transitions between active states
```

### 5. Mobile Menu
```javascript
// Hamburger menu with smooth slide-in animation
// Closes on link click or outside click
```

## 📱 Responsive Breakpoints

| Breakpoint | Width | Target Devices |
|------------|-------|----------------|
| Mobile | 320px - 768px | Phones |
| Tablet | 769px - 1024px | Tablets |
| Desktop | 1025px - 1440px | Laptops |
| Large Desktop | 1441px+ | Monitors, 4K |

## 🎨 CSS Techniques Used

- **Glassmorphism**: `backdrop-filter: blur()` with semi-transparent backgrounds
- **Gradient Text**: `background-clip: text` with linear gradients
- **Smooth Animations**: CSS transitions and keyframe animations
- **Flexbox & Grid**: Modern layout techniques
- **CSS Variables**: Dynamic theming and easy customization
- **Clamp()**: Fluid typography and spacing
- **Transform**: Hardware-accelerated animations
- **Filter Effects**: Blur, brightness, and glow effects

## 🚀 Performance Optimizations

- ✅ **No External Dependencies** - Pure vanilla JavaScript
- ✅ **Minimal DOM Queries** - Cached element references
- ✅ **Efficient Event Listeners** - Debounced scroll events
- ✅ **Hardware Acceleration** - Uses `transform` and `opacity` for animations
- ✅ **Lazy Loading Ready** - Structure supports image lazy loading
- ✅ **Semantic HTML** - Better SEO and accessibility
- ✅ **Mobile-First CSS** - Optimized for smaller devices first

## 📦 Installation & Setup

1. **Clone the repository**
   ```bash
   git clone https://github.com/gdatcu/george-datcu-portfolio.git
   cd george-datcu-portfolio
   ```

2. **Add your profile photo**
   - Replace `GeorgeSkillab0037.jpg` with your photo
   - Or update the `src` attribute in `index.html`

3. **Customize content**
   - Update personal information in `index.html`
   - Modify project details and links
   - Update social media links in footer

4. **Open in browser**
   ```bash
   # Simply open index.html in your browser
   # Or use a local server:
   python -m http.server 8000
   # Then visit: http://localhost:8000
   ```

## 🎨 Customization Guide

### Change Color Scheme
Edit CSS variables in `styles.css`:
```css
:root {
    --accent-blue: #your-color;
    --accent-cyan: #your-color;
    --bg-dark: #your-color;
}
```

### Modify Typography
Update Google Fonts import in `index.html` and font-family in `styles.css`

### Adjust Animations
Modify animation durations and easing in `styles.css`:
```css
transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
```

### Disable Mouse Aura
Comment out the mouse aura section in `script.js`

## 🌐 Deployment

### GitHub Pages
```bash
# Push to GitHub
git add .
git commit -m "Initial portfolio commit"
git push origin main

# Enable GitHub Pages in repository settings
# Select main branch and root folder
```

### Netlify
1. Drag and drop the folder to Netlify
2. Or connect your GitHub repository
3. Deploy automatically

### Vercel
```bash
# Install Vercel CLI
npm i -g vercel

# Deploy
vercel
```

## 📝 Customization Checklist

- [ ] Replace profile photo (`GeorgeSkillab0037.jpg`)
- [ ] Update name and title in hero section
- [ ] Modify about section content
- [ ] Update skills and tech stack
- [ ] Customize service offerings
- [ ] Add/remove projects
- [ ] Update GitHub and live demo links
- [ ] Change email address in footer
- [ ] Update LinkedIn profile URL
- [ ] Update GitHub profile URL
- [ ] Modify color scheme (optional)
- [ ] Adjust typography (optional)

## 🎯 Browser Support

- ✅ Chrome 90+
- ✅ Firefox 88+
- ✅ Safari 14+
- ✅ Edge 90+
- ✅ Opera 76+

## 📄 License

This project is open source and available under the [MIT License](LICENSE).

## 🤝 Contributing

Contributions, issues, and feature requests are welcome! Feel free to check the [issues page](https://github.com/gdatcu/george-datcu-portfolio/issues).

## 👤 Author

**George Datcu**
- GitHub: [@gdatcu](https://github.com/gdatcu)
- LinkedIn: [Your LinkedIn](https://linkedin.com/in/yourprofile)
- Email: george.datcu@example.com

## 🙏 Acknowledgments

- Design inspiration from modern SaaS platforms
- Typography: Google Fonts (Space Grotesk & Inter)
- Icons: Custom SVG line icons

---

⭐ **Star this repo if you found it helpful!**

Built with ❤️ by George Datcu