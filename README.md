# Data Analyst Portfolio

This is the source for my personal data analyst portfolio. It is a small, mostly static site where I share my work, skills, certifications, education, and ways to get in touch.

**Live portfolio:** https://vikasverse7.github.io/data-analyst-portfolio/

## About

I’m Vikas Gupta, a data analytics professional based in India. I enjoy taking a dataset, cleaning it up, asking useful questions, and presenting the answer in a way that is easy to understand.

My current interests include:

- SQL and database querying
- Python-based analysis
- Excel and Power Query
- Power BI and Tableau
- Data cleaning and exploratory analysis
- Data visualization and storytelling

The site is also the place I use to keep my projects and credentials up to date.

## Featured project

### SQL project

The repository includes an ecommerce/merchandise SQL project under [`projects/sql/`](projects/sql/). The scripts cover database setup and table relationships, with customers, products, and orders as the main entities.

- [`1_ecom.sql`](projects/sql/1_ecom.sql) — database and table setup
- [`2_ecom.sql`](projects/sql/2_ecom.sql) — additional project SQL
- [`3_ecom.sql`](projects/sql/3_ecom.sql) — additional project SQL

The project is best viewed as work in progress rather than a finished report: the scripts are useful starting points, and I’m continuing to improve the analysis and presentation of the work.

## Portfolio contents

- About and analytics focus
- Technical skills
- Published projects
- Education and certifications
- Resume download/upload support
- Contact form
- Dark and light themes
- Cloudflare Worker integration for portfolio owner actions

## Technical profile

The portfolio and project metadata are kept fairly simple:

- HTML and CSS for the main site
- JavaScript for theme switching, project rendering, filtering, and interactions
- JSON for project metadata
- SQL project scripts
- Cloudflare Workers for owner authentication and upload functionality

The main credentials shown on the site include:

- Google Data Analytics Professional Certificate
- Deloitte Data Analytics Job Simulation
- The Complete 2024 Web Development Bootcamp

Education shown on the portfolio:

- B.Tech in Computer Science & Engineering
- Graphic Era Hill University, Dehradun
- 2021–2025

## Running locally

No build step is needed for the static portfolio.

From the repository root, start a local server:

```powershell
python -m http.server 8000
```

Then open:

```text
http://localhost:8000
```

Project and certification assets are stored in the repository root and in the `projects/` directory.

## Worker

The optional Cloudflare Worker handles owner sign-in and portfolio upload features. Deployment variables and setup instructions are documented in [`worker/README.md`](worker/README.md).

The worker should not be used with placeholder or development credentials in a public deployment. Keep OAuth and delivery secrets in Cloudflare encrypted environment variables.

## Repository structure

```text
index.html                 Main portfolio page
projects.json              Project metadata
projects/                  Project folders and SQL scripts
*.pdf / *.jpg              Certificates and resume assets
vikas-profile.jpeg         Profile image
worker/                    Cloudflare Worker source and setup
```

## Connect

- GitHub: https://github.com/vikasverse7
- LinkedIn: https://www.linkedin.com/in/vikas-gupta-1b3752419/
- Portfolio: https://vikasverse7.github.io/data-analyst-portfolio/
