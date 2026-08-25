<!--Slider Start-->
<style>
.inp {
    border:none;
    border-bottom: 1px solid #454B1B;
    padding: 5px 10px;
    outline: none;
 }

[placeholder]:focus::-webkit-input-placeholder {
    transition: text-indent 0.4s 0.4s ease; 
    text-indent: -100%;
    opacity: 1;
 }
 
 	.form-label {
		font-weight: 500 !important;
		color: #000000 !important;
		font-family: 'Montserrat', sans-serif;
		font-size: 12px;
		text-align: left !important;
		margin-bottom: unset;
		position: absolute;
		top: -9px;
		z-index: 9;
		background: #fff;
		min-height: 6px !important;
		width: auto;
		left: 15px;
		padding: 0px 2px !important;
		white-space: nowrap;
		max-width: unset;
		text-transform: capitalize;
	 }
</style>
<div class=" p-3" style="background-image:url(<?php echo base_url(); ?>public/uploads/<?php echo $sliders[0]['photo']; ?>);" >

        <div class="row">
            <div class="col-md-12">
                <div class="card card-info ">
                    <div class="card-body">
                        <h4 class="text-success">Shipping Rates</h4>
                         <form action='/home/get_rate/' action='get'>
                        <div class="tab-content" id="pills-tabContent">
                            <div class="tab-pane fade show active" id="pills-home" role="tabpanel" aria-labelledby="pills-home-tab">
                                <div class="row">
                                   	<div class="col-md-6 mb-3">
    									<label class="form-label" for="form-sm-input">From </label>
    									 <select class='form-control form-control-sm ' name='from' id='from' required>
                                                    <option value="India">India</option>
                                                 
                                         </select>
    								</div>
                                    <div class="col-md-6 mb-3">
    									<label class="form-label " for="form-sm-input">To</label>
    									 <select class='form-control form-control-sm select2 ' name='toid' id='toid' required>
    									      <option value="<?php echo $_GET['toid']; ?>"> <?php echo $_GET['toid']; ?></option>
    									      <option value="Australia"> Australia</option>
                                                   <?php foreach ($country as $countrylist) {  ?>
                                                     <option value="<?php echo $countrylist['name']; ?>"> <?php echo $countrylist['name']; ?></option>
                                                     <?php } ?>
                                         </select>
    								</div>
                                </div>
                                <div class="row mb-3">
                                   	<div class="col-md-6 ">
										<label class="form-label" for="form-sm-input">Weight</label>
										<input class="form-control form-control-sm" type="number" step='0.01' id="weight" name='weight' value="<?php echo $_GET['weight']; ?>" placeholder="Weight" required>
									</div>
                                   
    									<input type='hidden'  name='type' id='type' value='ND' >
                                    <div class="col-md-6 ">
    									<label class="form-label" for="form-sm-input">Mobile number</label>
    										<input class="form-control form-control-sm" type="text"  id="phone" name='phone' minlength="10" value="<?php echo $_GET['phone']; ?>" placeholder="Mobile Number" required>
    									
    								</div>
    							
    							</div>	
                                   <button type="submit" class="btn btn-success" id="submit_btn"> calculate</button>
                                   
                                 
                             </div>
                        </div>
                         </form>
                    </div>
                </div>
            </div>
        </div>
    </div>

<style>
table {
  border-collapse: collapse;
  width: 100%;
  border: 1px solid #ddd;
}

th, td {
  text-align: left;
  padding: 16px;
}
</style>  
 <h4 style=' margin: 30px; border: 1px solid #4CAF50;'><?php echo $_GET['from'].'-'.$_GET['toid'].'- Weight :'.$_GET['weight']; ?> KG</h4>
  <div class="row">
           <div class="table-responsive" style=' margin: 30px; border: 1px solid #4CAF50;'>   
          
			  <table class="table" id="my-table-id" border=1>
				<thead>
				  <tr>
					<th>#</th>
					<th>Name</th>
					<th>amount</th>
						<th>Days</th>
					<th>Book Now</th>
				 </tr>
				</thead>
				<tbody>
            <?php
            
            //	$url="http://uniexgo.com/mobile/rateselect.php?from=dddd&toid=". urlencode($_GET['toid'])."&weight=".$_GET['weight'];
                                         //       $result = file_get_contents($url);
                                         
                                         $cno = str_replace("+", " ", $_GET['toid']);
                                         $curl = curl_init();

curl_setopt_array($curl, array(
  CURLOPT_URL => 'http://uniexgo.com/uniexgo/app/v1/api/get_rate',
  CURLOPT_RETURNTRANSFER => true,
  CURLOPT_ENCODING => '',
  CURLOPT_MAXREDIRS => 10,
  CURLOPT_TIMEOUT => 0,
  CURLOPT_FOLLOWLOCATION => true,
  CURLOPT_HTTP_VERSION => CURL_HTTP_VERSION_1_1,
  CURLOPT_CUSTOMREQUEST => 'POST',
 // CURLOPT_POSTFIELDS => array('from' => 'to','to' =>  urlencode($_GET['toid']),'type' => 'international','btype' => 'ND','weight' => $_GET['weight']),
  CURLOPT_POSTFIELDS => array('from' => 'to','to' => $cno,'type' => 'international','btype' => 'ND','weight' =>  $_GET['weight'] ),
  CURLOPT_HTTPHEADER => array(
    'Cookie: ci_session=9dbim8vkhrk4jon91vsimr6qgfpro53n'
  ),
));

$response = curl_exec($curl);

curl_close($curl);
//echo $response;
                                                $vars = json_decode($response, true);
                                                
                                                
		//print_r( $pricing[0]->name) ;
			//$i=0;
          //  foreach ($pricing as $row) {
			  for($i=0;$i<count($vars);$i++){
			      if($i < 4){
                ?>
				 <tr>
        <td><?php echo $i+1; ?></td>
        <td><?php echo $vars[$i]['showname']; ?></td>
        <td><?php echo $vars[$i]['finalrate']; ?></td>
        <td><?php echo $vars[$i]['message']; ?></td>
                <td><button class='success' >Book Now</button></td>

     
     
      </tr>
                <!--<div class="offset-md-2 col-md-8 offset-md-2 offset-lg-0 col-lg-4 offset-lg-0 offset-lg-0">
                    <div class="price-item">
                        <div class="price-header">
                           
                            <p><?php echo $row['subtitle']; ?></p>
                        </div>
                        <div class="price-body">
                            <?php echo $row['text']; ?>
                        </div>
                        <div class="price-footer">
                            <div class="button-df">
                                <a href="<?php echo $row['button_url']; ?>"><?php echo $row['button_text']; ?> <i class="fa fa-chevron-circle-right"></i></a>
                            </div>
                        </div>
                    </div>
                </div>-->
                <?php
				//$i++;
			      }
            }
            ?>         
</tbody>
  </table>
  
    </div>
</div>

      </div>
    </div>
	
	<script>
	    function onRowClick(tableId, callback) {
    var table = document.getElementById(tableId),
        rows = table.getElementsByTagName("tr"),
        i;
    for (i = 0; i < rows.length; i++) {
        table.rows[i].onclick = function (row) {
            return function () {
                callback(row);
            };
        }(table.rows[i]);
    }
};
 
onRowClick("my-table-id", function (row){
    var name = row.getElementsByTagName("td")[1].innerHTML;
      var rate = row.getElementsByTagName("td")[2].innerHTML;
      var weight = '<?php echo $_GET['weight'] ?>';
       var phone = '<?php echo $_GET['phone'] ?>';
    
       var country = '<?php echo $cno ?>';
    //document.getElementById('click-response').innerHTML = value + " clicked!";
    var message = "Enquiere Website - Uniex.in \n country :"+country+"\nWeight : "+weight+"\nrate :"+rate +"\nname :"+name+"\nphone :"+phone;
    console.log("value>>", name+rate+weight+country  +message);
    window.location.href = "/home/booking/?from=India&toid="+country+"&weight="+weight+'&rate='+rate+'&phone='+phone;
    var url ="http://uniexgo.com/whats/api/send.php?token=1777&no=Website-enquire&text="+encodeURI(message);
    /* $.get("http://uniexgo.com/whats/api/send.php?token=1777&no=Website-enquire&text="+encodeURI(message), function(data, status){
      //alert("Data: " + data + "\nStatus: " + status);
    });*/
//alert("Your Booking Received. We Will Contact you Shortly");
});
	</script>
	<br/<br/>
	
	<div class=" p-3" style="background-image:url(<?php echo base_url(); ?>public/uploads/<?php echo $sliders[0]['photo']; ?>);" >

        <div class="row">
                <div class="col-md-12">
                    <div class="card card-info ">
                        <div class="card-body">
                            <form action='http://uniexcourierandcargo.com/Track/tracking/' action='get'>
                                <div class="form-track-group input-group col-12">
                                    <div class="container">
                                        <h4 class="text-success">Track your Shipment</h4>
                                        <i style="font-size:24px" class="fa p-3">&#xf029;</i>
                                        <input class="inp col-10" name='awb' placeholder="Track your shipment" required/>
                                        <p>Separate multiple tracking numbers with a space or comma. </p>
                                    </div>
                                    <br>
                                    <div class="button-df">
                                        <button type="submit" class="btn btn-success" id="submit_btn"> Search </button>
                                    </div>
                                 </div>
                            </form>
                        </div>
                    </div>
                </div>

        </div>
    </div>