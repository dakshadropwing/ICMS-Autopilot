import React from 'react';
import Link from 'next/link';

export default function Service() {
    return (
        <>
            {/*Banner Start*/}
<div className="banner-slider" >
    <div className="bg"></div>
    <div className="bannder-table">
        <div className="banner-text">
            <h1></h1>
        </div>
    </div>
</div>
{/*Banner End*/}

{/*Service-Area Start*/}
<div className="service-page pt_60 pb_90">
    <div className="container">
        <div className="row">
            
                <div className="col-lg-4 col-md-6">
                    <div className="services-item effect-item">
                        <a href="service/view/" className="image-effect">
                            <div className="services-photo" ></div>
                        </a>
                        <div className="services-text">
                            <h3><a href="service/view/"></a></h3>
                            <p>
                                
                            </p>
                            <div className="button-bn">
                                <a href="service/view/"> <i className="fa fa-chevron-circle-right"></i></a>
                            </div>
                        </div>
                    </div>
                </div>
                
        </div>
    </div>
</div>
{/*Service-Area End*/}
        </>
    );
}
