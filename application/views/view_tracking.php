<!--Banner Start-->
<div class="banner-slider" style="background-image: url(<?php echo base_url(); ?>public/uploads/<?php echo $setting['banner_verify_subscriber']; ?>)">
    <div class="bg"></div>
    <div class="bannder-table">
        <div class="banner-text">
            <h1><?php echo SUCCESS_SUBSCRIPTION; ?></h1>
        </div>
    </div>
</div>
<!--Banner End-->

<style type="text/css">
.secondary_header {
    background: #000;
}
.bg-dark-blue.button{
	background: #2960db;
}
.bg-dark-blue.button:hover{
    background: #3360cc;	
}
.delievery_status .edd_date{
	color: #2960db;
}

#edd_undelivered_date{
    color: #2960db;
}

</style>		<style>
.mytooltip {
    position: relative;
    display: inline-block;
}
#map {
        height: 200px;
      }


ul.pagination.nps_courier_rating {
	flex-direction: row;
	flex-wrap: nowrap;
	justify-content: space-between;
	align-items: center;
	align-content: center;
	display: inline-flex;
	margin-bottom: 25px;
	width: 100% !important;
	padding: 0px 18px;
	padding-bottom: 20px
}

.recommend_info .pagination li .courier {
    display: block !important;
    text-align: center !important;
    -webkit-transition: width 0.3s !important;
    transition: width 0.3s !important;
    border: 0px !important;
    height: 65px !important;
    width: 100%;
    padding: 0px !important;
}
/*}*/
.pagination.nps_courier_rating li{
	width: 100%;
}

.pagination.nps_courier_rating img{
	height: 55px;
	display: block;
    margin: 0 auto;
}

#nps_courier_form{
	margin-left: 0px;
	padding-left: 0px;
	padding-right: 0px;
}

.mytooltip .tooltiptext {
    visibility: hidden;
    width: 140px;
    background-color: #555;
    color: #fff;
    text-align: center;
    border-radius: 6px;
    padding: 5px;
    position: absolute;
    z-index: 1;
    bottom: 150%;
    left: 50%;
    margin-left: -75px;
    opacity: 0;
    transition: opacity 0.3s;
    font-size: 14px;
}

.mytooltip .tooltiptext::after {
    content: "whatsapp";
    position: absolute;
    top: 100%;
    left: 50%;
    margin-left: -5px;
    border-width: 5px;
    border-style: solid;
    border-color: #555 transparent transparent transparent;
}

.mytooltip:hover .tooltiptext {
    visibility: visible;
    opacity: 1;
}

.otp_wrap{
	margin-top: 15px;
}
.modal-header .close:hover,.modal-header .close:focus{
	border: none;
	outline: none;
}
.otp_btn_block button{
	margin-right: 10px;
	margin-left: 10px;
}
input#otp_info::-webkit-inner-spin-button, 
input#otp_info::-webkit-outer-spin-button { 
  -webkit-appearance: none; 
}
#otp_info:hover, #otp_info:focus {
    -webkit-appearance: none !important;
}
@media (max-width: 968px){
	.recommend_info .pagination li .courier {
		height: 50px !important;
	    width: 100%!important;
	    font-size: 9px;
	}
	.pagination.nps_courier_rating img{
		height: 50px;
	}
}
@media (max-width: 767px){
	.mytooltip .tooltiptext{
		width: 70px;
		margin-left: -35px;
		font-size: 12px;
	}
}
@media (max-width: 968px){
	.nps_pagination .arrow_wrap_pagination{
		width: 100% !important;
	}
}
</style>
  
  
        <div>
            <header class="text-center">
	<div class="primary_header">
		<div class="container">
			<div class="row">
				<div class="col-xs-12">
			
				</div>
			</div>
		</div>
	</div>
	</header>
 <?php
 function curlget($url){
     $ch = curl_init();

    // Check if initialization had gone wrong*    
    if ($ch === false) {
        throw new Exception('failed to initialize');
    }

    $apiKey = '500b9bb570d4e2ab7e5e126e24941f05';
    
    // API auth credentials
    $apiUser = "mycourierapp";
    $apiPass = "uniex@!";
    
    // Better to explicitly set URL
    curl_setopt($ch, CURLOPT_URL, 	$url );
    curl_setopt($ch, CURLOPT_SSL_VERIFYPEER, false);
    // That needs to be set; content will spill to STDOUT otherwise
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, 1);
    
    curl_setopt($ch, CURLOPT_HTTPAUTH, CURLAUTH_ANY);
curl_setopt($ch, CURLOPT_HTTPHEADER, array("X-API-KEY: " . $apiKey));
curl_setopt($ch, CURLOPT_USERPWD, "$apiUser:$apiPass");

    // Set more options
    curl_setopt(/* ... */);
    
    $json = curl_exec($ch);
    return  $json;
     
 }
 
 
   if(isset($_GET["awb"])){
       	$date= date("d", strtotime("now"));
    			$day12= date("l", strtotime("now"));
    			$mon= date("M", strtotime("now"));
    			$yr= date("Y", strtotime("now"));
    			
	   $awb=$_GET["awb"];
	  	$url="https://mycourierapp.com/api/tracking/All/awb/".$awb;
	  	//	$url1="https://mycourierapp.com/";
	 
	 // $json = file_get_contents($url);

$json = curlget($url);

	  // echo $json.'sd' ;
        $data = json_decode($json,true);
        
      // var_dump($data);
       $status = $data['status'];
	 
	 	$feed1=0;
			$feed2=0;
			
	 	$url1="https://mycourierapp.com/api/tracking/feedback/awb/".$awb;
	    $json1=curlget($url1);
	   // $json1 = file_get_contents($url1);
        $data1 = json_decode($json1,true);
		if($data1['status']){
		    foreach($data1['message'] as $da ){
				$feed1 = $da['rating1status'];
			    $feed2 = $da['rating2status'];
			}
		}else{
			
				$feed1=5;
			$feed2=5;
		}
 if($status ){
	 foreach($data['message'] as $da ){
	   $dstatus = $da['tracking'];
	   if(strpos($dstatus,'Not') !== false){
	      $dstatus='IN TRANSIT Waiting for next Update';
	   }else  if(strpos($dstatus,'Found') !== false){
	      $dstatus='IN TRANSIT Waiting for next Update';
	   }else  if(strpos($dstatus,'on line') !== false){
	      $dstatus='IN TRANSIT Waiting for next Update';
	   }
	   	$Vendor = $da['ship_brand'];
	
	
		$bookdate = $da['date'];
		$awbno = $da['awbno'];
		$country = $da['dest'];
		$consignee= $da['cust_name'];
		$cid= $da['cust_id'];
		$awb = $da['awbno'];
			$fwdno = $da['awb_fwdno'];
		//	$dstatus = $da['tracking'];
	 }
	 //$dat =substr($awbno,0,2);
	
	 if( $Vendor!='1' && $Vendor!='2' && $Vendor!='3' && $Vendor!='5' ){
		 $track1="https://mycourierapp.com/api/tracking/Activity/awb/".$awb;
		 	// $trackjson1 = file_get_contents($track1);
		 	 $trackjson1 = curlget($track1);
            $trackdata1 = json_decode($trackjson1,true);
            
            	$trackstatus1 = $trackdata1['status'];
            	
            	
		        $date= date("d", strtotime("now"));
    			$day12= date("l", strtotime("now"));
    			$mon= date("M", strtotime("now"));
    			$yr= date("Y", strtotime("now"));
    		
    		    	$track1="https://mycourierapp.com/api/tracking/uniex/awb/".$awbno;
		 	
        		 //	 $trackjson1 = file_get_contents($track1);
        		 	$trackjson1 =  curlget($track1);
                    $trackdata2 = json_decode($trackjson1,true);
            		
            		$trackstatus2 = $trackdata2['status'];
            		
            		/*if($trackdata['status']['message']){
            			$trackstatus=true;
            		}else{
            				$trackstatus=false;
            		}*/
            		if($trackstatus2){
            			
            			 //foreach($trackdata2['message']['event'] as $da ){
            				
            			//	$date= date("d", strtotime(substr($trackdata2['message']['event'][0]['EventDateTime'],0,10)));
            			//	$day12= date("l", strtotime(substr($trackdata2['message']['event'][0]['EventDateTime'],0,10)));
            			//	 $mon= date("M", strtotime(substr($trackdata2['message']['event'][0]['EventDateTime'],0,10)));
            			//	 $yr= date("Y", strtotime(substr($trackdata2['message']['event'][0]['EventDateTime'],0,10)));
            				  $dstatus=$trackdata2['message']['event'][0]['EventName'];
            			// }
            		}else{
            			$date= date("d", strtotime("now"));
            			$day12= date("l", strtotime("now"));
            			$mon= date("M", strtotime("now"));
            			$yr= date("Y", strtotime("now"));
            		}
    		    
    			
    			
	 }else{
	      //echo  $Vendor.'gfffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff';
		 if($Vendor=='1'){
			 $Vendor1='dhl';
		 }else if($Vendor=='2'){
			  $Vendor1='fedex';
		 }else if($Vendor=='3'){
			  $Vendor1='aramex';
		 }else if($Vendor=='5'){
			  $Vendor1='dpex';
		 }
	    //  echo  $Vendor1.'qqqqqqqqqqqqqqqqqqqqqqqqqq';
	      $track1="https://mycourierapp.com/api/tracking/Activity/awb/".$awb;
		 //	 $trackjson1 = file_get_contents($track1);
		 	 $trackjson1 =curlget($track1);
            $trackdata1 = json_decode($trackjson1,true);
            
            	$trackstatus1 = $trackdata1['status'];
            	
	     
		 	$track="https://mycourierapp.com/api/tracking/".$Vendor1 ."/awb/".$fwdno;
		 //	echo $track;
		 	 //$trackjson = file_get_contents($track);
		 	 $trackjson =curlget($track);
            $trackdata = json_decode($trackjson,true);
    		
    		$trackstatus = $trackdata['status'];
    		
    		/*if($trackdata['status']['message']){
    			$trackstatus=true;
    		}else{
    				$trackstatus=false;
    		}*/
    		if($trackstatus){
    			
    			 foreach($trackdata['message']['event'] as $da ){
    				
    			//	$date= date("d", strtotime(substr($da['EventDateTime'],0,10)));
    			//	$day12= date("l", strtotime(substr($da['EventDateTime'],0,10)));
    			//	 $mon= date("M", strtotime(substr($da['EventDateTime'],0,10)));
    			//	 $yr= date("Y", strtotime(substr($da['EventDateTime'],0,10)));
    				  $dstatus=$da['EventName'];
    			 }
    		}else{
    			$date= date("d", strtotime("now"));
    			$day12= date("l", strtotime("now"));
    			$mon= date("M", strtotime("now"));
    			$yr= date("Y", strtotime("now"));
    		}
    		
    			$track1="https://mycourierapp.com/api/tracking/uniex/awb/".$awbno;
		 	
        		 	 //$trackjson1 = file_get_contents($track1);
        		 	 $trackjson1 = curlget($track1);
                    $trackdata2 = json_decode($trackjson1,true);
            		
            		$trackstatus2 = $trackdata2['status'];
            		
            		/*if($trackdata['status']['message']){
            			$trackstatus=true;
            		}else{
            				$trackstatus=false;
            		}*/
            		if($trackstatus2){
            			
            			 //foreach($trackdata2['message']['event'] as $da ){
            				
            					$date= date("d", strtotime("now"));
            			$day12= date("l", strtotime("now"));
            			$mon= date("M", strtotime("now"));
            			$yr= date("Y", strtotime("now"));
            			
            			//	$date= date("d", strtotime(substr($trackdata2['message']['event'][0]['EventDateTime'],0,10)));
            			//	$day12= date("l", strtotime(substr($trackdata2['message']['event'][0]['EventDateTime'],0,10)));
            			//	 $mon= date("M", strtotime(substr($trackdata2['message']['event'][0]['EventDateTime'],0,10)));
            			//	 $yr= date("Y", strtotime(substr($trackdata2['message']['event'][0]['EventDateTime'],0,10)));
            				  $dstatus=$trackdata2['message']['event'][0]['EventName'];
            			// }
            		}else{
            			$date= date("d", strtotime("now"));
            			$day12= date("l", strtotime("now"));
            			$mon= date("M", strtotime("now"));
            			$yr= date("Y", strtotime("now"));
            		}
	 }
	
			
		
   ?>

            <div class="content inner_page">
	<div id='main_cont' class="container">
			
		
		<div class="row">
		    
		    <div class="col-sm-12 col-xs-12">
					
					     <form action=''>
  <div class="form-group">
   
    <input type="text" class="form-control" id="awb" name='awb' aria-describedby="emailHelp" placeholder="Enter Tracking Number">
  
  </div>
  
  
  <button type="submit" class="btn btn-primary">Search</button>
</form>
				</div>
				<!-- tracking card -->
				<div class="col-sm-6 col-xs-12">
					<div class="hp_cards">
						<div class="hp_cards_info">
							<div class="clearfix  delievery_status">
								<div class="pull-left status_cont">
																<div class="status_check clearfix">
									<span>Status On <?php echo $country ; ?></span>
									<div class="edd_info">
										<span style='display: inline;' class="edd_day" id='edd_day'><?php echo $day12 ; ?></span>
										<strong class="edd_month" id='edd_month'><?php echo $mon ; ?></strong>
										<strong class="edd_date" id='edd_date'><?php echo $date ; ?><span class="year_txt"><?php echo $yr ; ?></span></strong>
									</div>
								</div>
								
									<!-- <span>Status</span> -->
										<!-- Delivered or RTO delivered -->
									<span id='shipment_status_label'>Status:</span>
									<strong id='shipment_status' >
																					<i class="check_delievery"></i>
																				<!-- undelivered -->
																				<?php echo $dstatus ; ?>
									</strong>
									
									
								</div>


								<div class="pull-right share_icon_wrap">
										<div class='pull-right'>
											<div class="mytooltip"> <i style='font-size: 24px;cursor: pointer;' onmouseout="outFunc()" onclick="copy_to_clipboard()" class="fa fa-whatsapp">	<span class="tooltiptext" id="myTooltip">via whatsapp</span></i> </div>
										</div>
									</div>

																							</div>



						</div>
					</div>
					<div class="">
												<div class="courier_info clearfix">
	
							<div class="pull-left courier_logo" style="background-image: url('../post_order/img/uniex.png');background-repeat: no-repeat;">
								
							</div>
							<div class="pull-left">
								<span><b>UNIEX</b></span>
								<!-- <a href="#" class="tracking_id">Support?</a> -->
							</div>
							<div class="pull-right">
								<span><b>Fwd No</b> </span>
								<span class="tracking_id"><?php echo $fwdno ; ?></span>
							</div>
							
						</div>
							<div class="delievery_info">
								<div class="delievery_list_wrap clearfix">
										<?php if($trackstatus2){ ?>	
								         <ul>
										 <?php foreach($trackdata2['message']['event'] as $da ){

											 ?>	
											 <li class='active'>
												<span><b>Activity : </b>  <activity> <?php echo  $da['EventName']; ?></activity></span>
												<span><b>Location : </b>  <activity><?php echo  $da['location']; ?></activity></span>
												<div class="date_info_wrap">
													<span class='date'><?php echo date("d M", strtotime(substr($da['EventDateTime'],0,10))); ?></span> 
													<span class='time'><?php echo date("h:i A", strtotime(substr($da['EventDateTime'],11))); ?></span>
												</div>
												<i class="circle_icon"></i>
											</li>
										  <?php } ?>							
										</ul>
							<?php }else {  ?>	
						
							<?php } ?>	
							<?php if($trackstatus){ ?>	
								         <ul>
										 <?php foreach(array_reverse($trackdata['message']['event']) as $da ){

											 ?>	
											 <li class='active'>
												<span><b>Activity : </b>  <activity> <?php echo  $da['EventName']; ?></activity></span>
												<span><b>Location : </b>  <activity><?php echo  $da['location']; ?></activity></span>
												<div class="date_info_wrap">
													<span class='date'><?php echo date("d M", strtotime(substr($da['EventDateTime'],0,10))); ?></span> 
													<span class='time'><?php echo date("h:i A", strtotime(substr($da['EventDateTime'],11))); ?></span>
												</div>
												<i class="circle_icon"></i>
											</li>
										  <?php } ?>							
										</ul>
							<?php }else { ?>	
								Waiting for Status Update
							<?php } ?>		
						
							
								<?php if($trackstatus1){ ?>	
								         <ul>
										 <?php foreach(array_reverse($trackdata1['message']['event']) as $da ){

											 ?>	
											 <li class='active'>
												<span><b>Activity : </b>  <activity> <?php echo  $da['EventName']; ?></activity></span>
												<span><b>Location : </b>  <activity><?php echo  $da['location']; ?></activity></span>
												<div class="date_info_wrap">
													<span class='date'><?php echo date("d M", strtotime(substr($da['EventDateTime'],0,10))); ?></span> 
													<span class='time'><?php echo date("h:i A", strtotime(substr($da['EventDateTime'],11))); ?></span>
												</div>
												<i class="circle_icon"></i>
											</li>
										  <?php } ?>							
										</ul>
							<?php }else { ?>	
						
							<?php } ?>		
							</div>
						</div>
					</div>
				</div>
				<!-- tracking card end-->

			<div class="col-sm-6 col-xs-12">
				<!-- order details -->
				<div class="hp_cards information_block">
					<div class="hp_cards_info">
						<h5><i class="order_detail_icon"></i>Shipment Details</h5>
						<div class="clearfix mb-20">
							<span class="pull-left"><b>Shipment ID</b> </span><span class="pull-right  right_info">Uni-<?php echo $awb ; ?></span>
						</div>
						<div class="clearfix mb-20">
							<span class="pull-left"><b>Shipment Placed On</b></span> <span class="pull-right  right_info"><?php echo date("dS M Y", strtotime($bookdate)); ?></span>
						</div>
						<div class="clearfix mb-20">
							<span class="pull-left"><b>Consignee</b></span> <span class="pull-right  right_info"><?php echo $consignee; ?></span>
						</div>	
						<div class="clearfix mb-20">
							<span class="pull-left"><b>Destination</b> </span><span class="pull-right  right_info"><?php echo $country ; ?></span>
						</div>
						
											</div>
				</div>
				<!-- order details end-->
					<!-- color file start-->
						<div class="recommend_info text-center success_info" style="display: none;"  id="courier_nps_success"> 
						   <i class="success_icon"></i> <strong>Thank You</strong> <span>Your feedback helps us improve the service</span>
						 </div>
						 
						<div  class="recommend_info nps_pagination text-center" id="nps_courier_form">
							<p> How was your Delivery Experience?</p>
							<ul class="pagination nps_courier_rating">
								<li data-rating='1'>
									<a href="javascript:void(0);" class="courier"> <img src="../post_order/img/feedback/courier/non-colored/1-grey-icon.png" data-colored="../post_order/img/feedback/courier/colored/1-color-icon.png" data-non_colored="../post_order/img/feedback/courier/non-colored/1-grey-icon.png" href="javascript:void(0);" class="hover-image"> <span style="padding-top: 4px; display: inline-block;">TERRIBLE </span> </img>
									</a>
								</li>
								<li data-rating='2'>
									<a href="javascript:void(0);" class="courier"> <img src="../post_order/img/feedback/courier/non-colored/2-grey-icon.png" data-colored="../post_order/img/feedback/courier/colored/2-color-icon.png" data-non_colored="../post_order/img/feedback/courier/non-colored/2-grey-icon.png" href="javascript:void(0);" class="hover-image"> <span style="padding-top: 4px; display: inline-block;">BAD </span> </img>
									</a>
								</li>
								<li data-rating='3'>
									<a href="javascript:void(0);" class="courier"> <img src="../post_order/img/feedback/courier/non-colored/3-grey-icon.png" data-colored="../post_order/img/feedback/courier/colored/3-color-icon.png" data-non_colored="../post_order/img/feedback/courier/non-colored/3-grey-icon.png" href="javascript:void(0);" class="hover-image"> <span style="padding-top: 4px; display: inline-block;">OKAY </span> </img>
									</a>
								</li>
								<li data-rating='4'>
									<a href="javascript:void(0);" class="courier"> <img src="../post_order/img/feedback/courier/non-colored/4-grey-icon.png" data-colored="../post_order/img/feedback/courier/colored/4-color-icon.png" data-non_colored="../post_order/img/feedback/courier/non-colored/4-grey-icon.png" href="javascript:void(0);" class="hover-image"> <span style="padding-top: 4px; display: inline-block;">GOOD </span> </img>
									</a>
								</li>
								<li data-rating='5'>
									<a href="javascript:void(0);" class="courier"> <img src="../post_order/img/feedback/courier/non-colored/5-grey-icon.jpg" data-colored="../post_order/img/feedback/courier/colored/5-color-icon.png" data-non_colored="../post_order/img/feedback/courier/non-colored/5-grey-icon.jpg" href="javascript:void(0);" class="hover-image"> <span style="padding-top: 4px; display: inline-block;">EXCELLENT </span> </img>
									</a>
								</li>
							</ul>
							<form style="display: flex; padding: 0px 15px 0px 15px;">
								<input type="hidden" name='nps_courier_score' id="nps_courier_score" value="">
								<error class='error' style='display:none;margin-bottom: 5px;'></error>
								<button class="btn bg-dark-blue button submit_btn submit_courier_nps" id='submit_courier_nps' type="button" style="float: left;">Submit</button>
							</form>
						</div>
						
						
						<!-- color file end-->	
                      <div class="recommend_info text-center success_info" style="display: none;"   id="nps_success"> 
						   <i class="success_icon"></i> <strong>Thank You</strong> <span>Your feedback helps us improve the service</span>
						 </div>
						 
						 
						 
						<div class="recommend_info" id="nps_form">
						<p><b> Based on your recent interaction with Uniex, how likely are you to recommend Uniex to friends &amp; family?</b></p>

						<ul class="pagination nps_rating">
														<li data-rating='0'>
								<a class="red" href="javascript:void(0);">0</a>
																<div class='visible-xs'>
									<i class="fa fa-angle-down"></i>
								</div>
															</li>
														<li data-rating='1'>
								<a class="red" href="javascript:void(0);">1</a>
															</li>
														<li data-rating='2'>
								<a class="red" href="javascript:void(0);">2</a>
															</li>
														<li data-rating='3'>
								<a class="red" href="javascript:void(0);">3</a>
															</li>
														<li data-rating='4'>
								<a class="red" href="javascript:void(0);">4</a>
															</li>
														<li data-rating='5'>
								<a class="red" href="javascript:void(0);">5</a>
															</li>
														<li data-rating='6'>
								<a class="red" href="javascript:void(0);">6</a>
															</li>
														<li data-rating='7'>
								<a class="yellow" href="javascript:void(0);">7</a>
															</li>
														<li data-rating='8'>
								<a class="yellow" href="javascript:void(0);">8</a>
															</li>
														<li data-rating='9'>
								<a class="green" href="javascript:void(0);">9</a>
															</li>
														<li data-rating='10'>
								<a class="green" href="javascript:void(0);">10</a>
																<div class='visible-xs'>
									<i class="fa fa-angle-down"></i>
								</div>
															</li>
													</ul>
						<div class="clearfix arrow_wrap_pagination">
							<a href="javascript:void(0);" class="extremely_arrow"><i class="fa fa-angle-down  hidden-xs"></i> Not at all likely</a>
							<a href="javascript:void(0);" class="likely_arrow"><i class="fa fa-angle-down  hidden-xs"></i>Extremely likely </a>
						</div>
						<form>
							<label>Remarks</label>
							<input type="hidden" name='nps_score' id="nps_score" value="">
							<input type="text"  name='nps_review' maxlength='250'  id="nps_review" required placeholder="Please enter your remarks (Max. 250 characters)">

							<button  class="btn bg-dark-blue button submit_btn submit_nps" id='submit_nps' type="button">Submit</button>
						</form>
					</div>
												</div>
		</div>

		<div class="row">
				<div class="col-sm-12 col-xs-12">
					
					 <div class="hp_cards" style="margin: 10px 0px 0px 0px!important;text-align:center;">
					   <h4 style="background: #dacae8;color: #000;padding: 14px;font-size: 15px;font-weight: 400; border-radius: 12px;">
					      Staying in line with the current lockdown in various parts of the country, there will be a delay in delivering your orders as most of our courier partners have halted operations while others are short staffed. We are constantly monitoring the situation and working with our courier partners to get your orders delivered as soon as possible. We request you to bear with us in this challenging situation.
					   </h4>
					 </div>  

				<!--	<div class="hp_cards recommend_info" style="margin: 20px 0px 0px 0px!important;">
						<center>You don't have access to take any action on the tracking page. <a href="javascript:void(0);" onclick="open_otp_modal();"><strong>Click here</strong></a> to verify yourself as a buyer.</center>
					</div>-->
					<input id="fbTest" type="hidden" value="" />
				</div>
			</div>
		<!-- text updates -->
				<!-- text updates end-->

		<!-- banners -->
				<!-- banners end -->
	</div>
</div>

<?php
 
   }else{
?>
          <div class="content inner_page">
	<div id='main_cont' class="container">
					
	<div class="row">
				<div class="col-sm-12 col-xs-12">
					
					 <div class="hp_cards" style="margin: 10px 0px 0px 0px!important;text-align:center;">
					   <h4 style="background: #dacae8;color: #000;padding: 14px;font-size: 15px;font-weight: 400; border-radius: 12px;">
					      Staying in line with the current lockdown in various parts of the country, there will be a delay in delivering your orders as most of our courier partners have halted operations while others are short staffed. We are constantly monitoring the situation and working with our courier partners to get your orders delivered as soon as possible. We request you to bear with us in this challenging situation.
					   </h4>
					 </div>  

					<div class="hp_cards recommend_info" style="margin: 20px 0px 0px 0px!important;">
						<center>Not Found Details</center>
					</div>
					<input id="fbTest" type="hidden" value="" />
				</div>
			</div>
			</div>
			</div>
<?php
 }
   }
?>			
<input type="hidden" value="0" id="is_redirect">
<div class="modal" id="otpModal" tabindex=
"-1" role="dialog" style="display: none;">
	<div class="modal-dialog" role="document">
		<div class="modal-content">
			<div class="modal-header">
				<button type="button" id="closeModal" class="close" data-dismiss="modal" aria-label="Close"><span aria-hidden="true">&times;</span></button>
				<h4 class="modal-title">Verify OTP</h4>
			</div>
			<div class="modal-body text-center">
				<div class="row">
					<div class="col-md-12">
						<p>We have <span id='proceedtext1'>re-</span>sent an OTP on this number xxxxxx2806 to verify you as a buyer.</p><p id="proceedtext">Please enter it to proceed further.</p>
					</div>
				</div>
				<div class="row" style="display: none;" id="showError">
					<div class="col-xs-12 col-sm-8 col-sm-offset-2">
						<p class="text-danger" id="otp_err">Invalid OTP</p>
					</div>
				</div>

				<div class="form-group">
					<div class="row">
						<div class="col-xs-12 col-sm-8 col-sm-offset-2 otp_wrap">
							<input type="number" class="form-control" name="otp" placeholder="Enter OTP"  id="otp_info"/>
						</div>
					</div>
				</div>
				<div class="button_wrap product_return otp_btn_block">
					<button  type="button" class="btn btn-labeled bg-dark-blue btn-primary" id="otpVerify"><span class="btn-label"></span>Verify OTP</button>
					<button id="resendOtp" type="button" class="btn btn-primary" disabled>Resend OTP</button>
				</div>
			</div>
		</div><!-- /.modal-content -->
	</div><!-- /.modal-dialog -->
</div>

<input type="hidden" value='<?php echo $cid; ?>' id="token" name="token">
<input type="hidden" value='<?php echo $awb; ?>' id="awb" name="awb">
<input type="hidden" name="url" id="url" value="">
<input type="hidden" name="api_url" id="api_url" value="">
<input type="hidden" name="order_id" id="order_id" value="109878595">

<input type="hidden" value='<?php echo $feed1; ?>' id="feed1" name="feed1">
<input type="hidden" value='<?php echo $feed2; ?>' id="feed2" name="feed2">
            
            <footer>
	<div class="container">
		<div class="row">
			<div class="col-xs-12">
								<div class="pull-left contact_detail">
										<a href="mailto:uniexcs@gmail.com"> <b>Email Us At:</b> uniexcs@gmail.com</a>
															<i class="hidden-xs" style="font-style: normal;">|</i> <a href="tel:7448484801">  <b>Call Us At :</b> 74 48 48 48 01</a>
															<i class="hidden-xs" style="font-style: normal;">|</i> <a target='_blank' href=""><b>Privacy Policy</b></a>
									</div>
								<div class="pull-right foot_logo text-right">
					<span>Powered By UNIEX  <a target="_blank" href="http://uniexcourierandcargo.com"><div class="pull-left courier_logo" style="background-image: url('../post_order/img/uniex.png');background-repeat: no-repeat;">
								
							</div></a>  </span>   
				</div>
			</div>
		</div>
	</div>
</footer>
<script src="https://ajax.googleapis.com/ajax/libs/jquery/3.5.1/jquery.min.js"></script>
<script src="https://maxcdn.bootstrapcdn.com/bootstrap/3.3.7/js/bootstrap.min.js"></script>


<script type="text/javascript">
	function set_body_height(){
		if(!$('#main_cont').length) return;
	    //fix body height
	    height = $(window).height();
	    if($('.primary_header').length){
	    	height -= $('.primary_header').outerHeight();
	    }

	    if($('.secondary_header').length){
	    	height -= $('.secondary_header').outerHeight();
	    }

	    if($('footer').length){
	    	height -= $('footer').outerHeight();
	    }
	    $('#main_cont').css('min-height', height +'px');
	}

	$(document).ready(function(){
	  

		//hide it when clicking anywhere else except the popup and the trigger
		$(document).on('click touch', function(event) {
			 
			 $('.navbar-collapse').removeClass('right_block');
			 $(".navbar-collapse").attr("aria-expanded","true");
			 $(".navbar-collapse").addClass("in");
			 //$('body > div').addClass('content_overlay');
			 
			 $(".navbar-collapse").css("height" , "100%");
		  	 if (!$(event.target).parents().addBack().is('.navbar')) {
		     $('.navbar-collapse').addClass('right_block');
		     $(".navbar-collapse").attr("aria-expanded","false");
		     //$('body > div').removeClass('content_overlay');
		  }
		 
		});
		 
		// Stop propagation to prevent hiding when clicking on it
		$('.navbar-collapse').on('click touch', function(event) {
		  event.stopPropagation();
		});
	});
    

	
</script>
        </div>
        


	<script>

		function open_otp_modal()
		{
			setTimeout(()=>{ $('#resendOtp').attr('disabled', false); },5000 );
			
			// if(document.cookie.indexOf('otp_resend_status') > -1)/*if cookie does not exists*/
			// {
				$('#otp_info').val();
				$('#proceedtext').hide();
				$('#proceedtext1').hide();
				$('#is_redirect').val(1);			
				$('#otpModal').show();
				// return true;
			// }
			$.ajax({
				type: 'POST',
				data: {
					'awb' : $('#awb').val(),
					'for' : 'login'
				},
				url:  '/tracking/send-otp',
				success: function(data){
					$('#otp_info').val('');
					$('#proceedtext').hide();
					$('#proceedtext1').hide();
					$('#is_redirect').val(1);			
					$('#otpModal').show();
					setCookie();
				},
				error: function(data, exception){
					$('#otp_err').text(data.responseJSON.message)
					$('#showError').show();
					$("#otpVerify").attr("disabled", false);
					// alert('Something went wrong. Please try again.')
				}
			});
			// $('#return_btn').hide();

		}
	</script>

<script type="text/javascript">

	function setCookie()
	{
		var date = new Date();
        date.setTime(date.getTime()+(15*60*1000));//set cookie for 15 minute
		document.cookie = "otp_resend_status=1; expires="+date.toGMTString()+"; path=/";
	}

	set_body_height();
	var api_url = $('#api_url').val();

	//copy to clipboard
	function copy_to_clipboard() {
		var copy = document.getElementById("awb").value ;	
			var copyText ='http://uniexcourierandcargo.com/Track/tracking/?awb='+copy;
		window.open('whatsapp://send?text='+copyText);
	//	var textArea = document.createElement("textarea");
	 //   textArea.value = copyText;
	//	var body = document.getElementsByTagName("body")[0];
	 //   body.appendChild(textArea);
	 //   textArea.select();
	 //   document.execCommand('copy');
	 //   document.body.removeChild(textArea);
	//	var tooltip = document.getElementById("myTooltip");
	//	tooltip.innerHTML = "Copied";
	}

	

	function get_edd(){
	    $.ajax({
	        type: 'GET',
	        data: {},
	        url: api_url + '/pocx/order-edd/' + $('#order_id').val(),
	        success: function(data){
	        	$('#edd_loader').hide();

				$('#edd_day').html(data.display_day);
				$('#edd_date').html(data.display_date + '<span class="year_txt">'+ data.display_year +'</span>');
				$('#edd_month').html(data.display_month);
				$('#delay_text').text("(" + data.delay_text + ")");

				if(data.undelivered_date) {
					$('#delay_text').hide();
					$('#edd_date_1').html(data.undelivered_date + '<span class="year_txt">'+ data.undelivered_year +'</span>');
					$('#edd_day_1').html(data.undelivered_day);
					$('#edd_month_1').html(data.undelivered_month);
					$('#edd_text').html(data.undelivered_text);
					$('#divider_date').show();
					$('.status_check').addClass('multiple_date');
					$('#edd_info_1').show();
				}

				$('.edd_info').show();
	        },
	        error: function(){
	        	$('#edd_loader').hide();
	        }
	    });	
	}

	if($('#edd_loader').length){
		get_edd();
	}

	$(document).ready(function(){
		var feed1 = $('#feed1').val();
		var feed2 = $('#feed2').val();
		
		if(feed1==0){
			$('#nps_courier_form').show();
						$('#courier_nps_success').hide();
		}else{
			$('#nps_courier_form').hide();
						$('#courier_nps_success').show();
		}
		
		if(feed2==0){
			$('#nps_form').show();
						$('#nps_success').hide();
		}else{
			$('#nps_form').hide();
						$('#nps_success').show();
		}
		//nps rating click
		$('body').on('click', '.nps_rating li a', function(){
			$(this).parents('.nps_rating').find('li').removeClass('active');
			$(this).parent('li').addClass('active');
			$('#nps_form #nps_score').val($(this).parent('li').data('rating'));
		});

		$('body').on('click', '.nps_courier_rating li a', function(){
				//$(this).parent('li').addClass('active');
			$('#nps_courier_form #nps_courier_score').val($(this).parent('li').data('rating'));
		
		});

		//nps submit
		$('body').on('click', '#submit_nps', function(e){
			$('#nps_form .error').hide();
			e.preventDefault();
			var rating = $('#nps_form #nps_score').val();
			if(rating == ''){
				$('#nps_form .error').text("Please provide a rating.").show();
				return;
			}
			var comments = $('#nps_review').val();
		
		    $.ajax({
		        type: 'POST',
		        data: {
		        		'awb' : $('#awb').val(),
		        		'token' : $('#token').val(),
		                'rating': rating,
		                'comments': comments,
		                'feedback_type' : '2'
		            },
		        url: 'https://mycourierapp.com/feedback/',
		        success: function(data){
		        //	if(data.success){
						$('#nps_form').hide();
						$('#nps_success').show();
		        //	}
		        //	else{
		        //		$('#nps_form .error').text(data.message).show();
		        //	}
		        },
		        error: function(){
		        	$('#nps_form .error').text("Something went wrong.").show();
		        }
		    });		
		});


		$('body').on('click', '#submit_courier_nps', function(e){
			$('#nps_courier_form .error').hide();
			e.preventDefault();
			var rating = $('#nps_courier_form #nps_courier_score').val();
			if(rating == ''){
				$('#nps_courier_form .error').text("Please provide a rating.").show();
				return;
			}
		
		    $.ajax({
		        type: 'POST',
		        data: {
		        		'awb' : $('#awb').val(),
		        		'token' : $('#token').val(),
		                'rating': rating,
		                'comments': '',
		                'rating' : rating,
		                'feedback_type' : '1'
		            },
		        url: 'https://mycourierapp.com/feedback/',
		        success: function(data){
		        //	if(data.success){
						$('#nps_courier_form').hide();
						$('#courier_nps_success').show();
		        //	}
		        //	else{
		        //		$('#nps_courier_form .error').text(data.message).show();
		        //	}
		        },
		        error: function(){
		        	$('#nps_courier_form .error').text("Something went wrong.").show();
		        }
		    });		
		});

		//tex subscription 
		$('body').on('click', '#text_subscribe', function(e){
			$('#text_subscribtion_form .error').hide();
			$('#text_subscribtion_form .success').hide();
			// e.preventDefault();
			var phone = $('#text_subscribtion_form #phone').val();
			if(!phone){
				$('#text_subscribtion_form .error').text('Please provide a phone number.').show();
				return false;
			}
		
		    $.ajax({
		        type: 'POST',
		        data: {
		        		'awb' : $('#awb').val(),
		        		'token' : $('#token').val(),
		                'phone': phone,
		            },
		        url: api_url + '/pocx/subscribe-notification',
		        success: function(data){
		        	if(data.success){
		        		$('#notification_phone').text('+91-'+phone);
		        		$('#text_subscribtion_form #phone').val('');
		        		$('#text_subscribtion_form .success').text('Phone number updated successfully.').show();
		        	}
		        },
		        error: function(jqXHR, exception){
		        	if(jqXHR.status == 422){
		        		errors  = '';
						$.each(jqXHR.responseJSON.errors, function(key,val) {
				            errors += val + "\n";
				        });
				        $('#text_subscribtion_form .error').text(errors).show();
		        	}
		        	else{
		        		$('#text_subscribtion_form .error').text('Invalid Request').show();
		        	}
		        }
		    });		
		});

		$('body').on('click', '#return_btn', function (e) {

			e.preventDefault();
			returnFunctionality();
			setTimeout(()=>{ $('#resendOtp').attr('disabled', false); },5000 );
		});

		$(document).on('click','#resendOtp',()=>{
			resendOtp();
		});

		function resendOtp(){
			$('#otp_info').val();
			$('#proceedtext').hide();
			$('#proceedtext1').hide();
			$('#is_redirect').val(1);			
			$('#otpModal').show();
			
			$.ajax({
				type: 'POST',
				data: {
					'awb' : $('#awb').val(),
					'for' : 'login'
				},
				url:  '/tracking/send-otp',
				success: function(data){
					$('#otp_info').val('');
					$('#proceedtext').show();
					$('#proceedtext1').show();
					$('#is_redirect').val(1);
					$('#showError').hide();
					$('#otp_err').hide()
					$('#otpModal').show();
				},
				error: function(data, exception){
					$('#otp_err').text(data.responseJSON.message)
					$('#otp_err').show();
					$('#showError').show();
					$("#otpVerify").attr("disabled", false);
				}
			});
		}

		function sendOtp(){
			setTimeout(()=>{ $('#resendOtp').attr('disabled', false); },5000 );
			
			// if(document.cookie.indexOf('otp_resend_status') > -1)/*if cookie does not exists*/
			// {
				$('#otp_info').val();
				$('#proceedtext').hide();
				$('#proceedtext1').hide();
				$('#is_redirect').val(1);			
				$('#otpModal').show();
				// return true;
			// }
			$.ajax({
				type: 'POST',
				data: {
					'awb' : $('#awb').val(),
					'for' : 'login'
				},
				url:  '/tracking/send-otp',
				success: function(data){
					$('#otp_info').val('');
					$('#proceedtext').hide();
					$('#proceedtext1').hide();
					$('#is_redirect').val(1);			
					$('#otpModal').show();
					setCookie();
				},
				error: function(data, exception){
					$('#otp_err').text(data.responseJSON.message)
					$('#showError').show();
					$("#otpVerify").attr("disabled", false);
					// alert('Something went wrong. Please try again.')
				}
			});
		}

		function returnFunctionality(){
			var token = $('#token').val();
			$('#is_redirect').val(0);

			if(!token)
			{
				sendOtp()
				$('#return_btn').hide();
			}else {
				$.ajax({
					type: 'GET',
					data: {
						'awb': $('#awb').val(),
						'token': token
					},
					url: '/tracking/return-validate',
					success: function (data) {
						window.location.href = "/tracking/" + $('#awb').val() + '/return?token=' + token;
					},
					error: function (data) {
						$('.error_msg').html(data.responseJSON.message).show();
						$('#return_btn').hide();
					}
				});
			}
		}

		$('#closeModal').click(function () {
			$('#otpModal').hide();
			var msg = document.getElementsByClassName('error_msg').length;
			if(!msg)$('#return_btn').show();
			$('#showError').hide();
			$('#otp_info').val('');
		});
		$('#otp_info').on('keyup',function(e){
			if($(this).val().length > 6 ){
				$(this).val($(this).val().substr(0, 6));
			}
		});

		$('#otpVerify').click(function () {

			var otp = $('#otp_info').val();

			if(otp) {
				verifyOtp(otp);
			}
		});

		function verifyOtp(otp){
			$("#otpVerify").attr("disabled", true);
			var redirect = $('#is_redirect').val();
			$.ajax({
				type: 'POST',
				data: {
					'awb' : $('#awb').val(),
					'otp' : otp
				},
				url:  'verify-otp',
				success: function(data){

					var token = data.token;

					if(typeof redirect !=='undefined' && redirect ==1)
					{
						var url = window.location.href;
						var arr = url.split('?');
						if (url.includes('?')) {
						  url = url + '&token='+token
						}
						else
							url = url + '?token='+token;
						window.location = url;
					}
					else
					{
						$.ajax({
							type: 'GET',
							data: {
								'awb': $('#awb').val(),
								'token': token
							},
							url: '/tracking/return-validate',
							success: function (data) {
								window.location.href = "/tracking/" + $('#awb').val() + '/return?token=' + token;
							},
							error: function (data) {
								$('.error_msg').html(data.responseJSON.message);
								$('#otp_err').text(jqXHR.responseJSON.message)
								$('#showError').show();
								$('#return_btn').hide();
								$('#otpModal').hide();
							}
						});
					}
				},
				error: function(jqXHR, exception){
					$('#otp_err').text(jqXHR.responseJSON.message)
					$('#otp_err').show();
					$('#showError').show();
					$("#otpVerify").attr("disabled", false);
				}
			});

		}
	});

$(".hover-image").hover(function(){
	if(!$(this).hasClass('hovered')){
		$(this).addClass('hovered');
		fireEvent($(this), 'hovered', {'mouse_in': true});
	}
}, function(){
	if($(this).hasClass('hovered')){
		$(this).removeClass('hovered');
		fireEvent($(this), 'hovered', {'mouse_in': false});
	}
}).click(function(){
	$(".hover-image").removeClass('hovered');
	$(".hover-image").each(function(){
		fireEvent($(this), 'hovered', {'mouse_in': false});
	});
	fireEvent($(this), 'hovered', {'mouse_in': true});
}).on('hovered', function(event, data){
	$img = $(event.target);
	if(data.mouse_in){
		$img.attr('src', $img.attr('data-colored'));
	}else{
		$img.attr('src', $img.attr('data-non_colored'));
	}
});

function fireEvent($element, event, attributes){
	$element.trigger(event, [attributes]);
}

</script>