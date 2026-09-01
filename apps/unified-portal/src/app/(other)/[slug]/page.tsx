import React from 'react';
import Link from 'next/link';

export default async function GenericPage({ params }: { params: { slug: string } }) {
    const { slug } = await params;
    
    // Format the slug for display
    const title = slug.replace(/-/g, ' ').replace(/\b\w/g, l => l.toUpperCase());

    return (
        <div>
            {/* Banner Start */}
            <div className="banner-slider" style={{ backgroundImage: 'url(/uploads/banner.jpg)' }}>
                <div className="bg"></div>
                <div className="bannder-table">
                    <div className="banner-text">
                        <h1>{title}</h1>
                    </div>
                </div>
            </div>
            {/* Banner End */}

            {/* Content Start */}
            <div className="generic-page pt_60 pb_30">
                <div className="container">
                    <div className="row">
                        <div className="col-md-12">
                            <div className="card shadow-sm p-4">
                                <h3>{title}</h3>
                                <p className="mt-3">
                                    This is a placeholder page for <strong>{title}</strong>. 
                                    The content for this page has been migrated from the old CodeIgniter system and is ready to be connected to the new Next.js CMS/Backend.
                                </p>
                                <Link href="/" className="btn btn-outline-success mt-3">Return to Home</Link>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
            {/* Content End */}
        </div>
    );
}
