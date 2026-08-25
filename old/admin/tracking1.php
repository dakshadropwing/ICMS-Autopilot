<?php 
include("session_making.php");
 include("tracking_action.php");
?>
<link href="stylesheet.css" rel="stylesheet" type="text/css" />
<link href="stylesheet1.css" rel="stylesheet" type="text/css" />
<link rel="stylesheet" href="calendar.css" />
<script language="JavaScript" src="calendar_eu.js"></script>
<script language="javascript" src="showcalendar.js"></script>
<body>
<table width="900" border="0" align="center" cellpadding="0" cellspacing="0">
  <tr>
    <td align="center" valign="top"></td>
  </tr>
  <tr>
    <td align="left" valign="top" height="10"></td>
  </tr>
  <?php		
			 $srt="select sh.*,con.* from t_ship_details AS sh LEFT JOIN t_country AS con ON con.f_counid=sh.f_destination where sh.f_awb_no='".$_REQUEST['id']."'";
				$ret=mysql_query($srt);
			    $rs = mysql_fetch_array($ret);
				  $aw=$rs['f_awb_no'];
				  $shipon=$rs['f_booking_date'];
				 $ori=$rs['f_origin'];
				 $dest=$rs['f_destination'];
				 $fwdn=$rs['f_site'];
				 $fsit=$rs['f_fwd_no'];
				 $rat=$rs['f_rateby'];
				 $shid = $rs['f_ship_id'];
			?>
            
            <?php
			if(isset($_POST['ckdel']))
       {
    if(is_array($_POST['track']))
    {
   foreach($_POST['track'] as $key=>$val)
   {
      $sqldel="delete from t_transac_details where f_trans_id='$val'";
	  mysql_query($sqldel);
	 }
    
   
}
}
			
			?>
			
			
			
							 
				
  <tr>
    <td align="left" valign="top"><table width="100%" border="0" cellspacing="0" cellpadding="0">
      <tr>
        <td width="27" align="left" valign="top" class="tbtoplft"></td>
        <td width="846" align="center" valign="middle" class="tbtopbg"><span class="tttxt">Tracking Entry</span> </td>
        <td width="27" align="left" valign="top" class="tbtoprit">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tblftbg">&nbsp;</td>
        <td align="center" valign="top" bgcolor="#F2FAFD">
		<form id="form1" name="form1" method="post" action="">
          <br/><table width="800" border="0" align="center" cellpadding="0" cellspacing="0">
            <tr>
              <td height="30" colspan="6" align="center" valign="top"><table width="72%" border="0" cellspacing="0" cellpadding="0">
                <tr>
                  <td width="19%" height="30" align="left" valign="middle"><span class="formtxt">Airway Number</span></td>
                  <td width="34%" align="left" valign="middle"><span class="tttxl">:<?php echo $aw;?></span></td>
                  <td width="25%" align="left" valign="middle"><span class="formtxt">Origin Address </span></td>
                  <td width="22%" align="left" valign="middle"><span class="tttxl">:<?php echo $ori;?></span></td>
                </tr>
                <tr>
                  <td height="30" align="left" valign="middle"><span class="formtxt">Shipped On</span></td>
                  <td align="left" valign="middle"><span class="tttxl">:<?php echo $shipon;?></span></td>
                  <td align="left" valign="middle"><span class="formtxt">Destination Address</span></td>
                  
                  <?php
												       if($rat=="Zone")
													   {
													      
													       $sel = "select * from t_zone_country where f_conid='$dest'";
														   $fet = mysql_query($sel);
														   $fetc = mysql_fetch_array($fet);
														   $sr=$fetc['f_zocountry'];
												              
												     }
                                                       elseif($rat=="Special")
													   {
													      
													       $sel1 = "select * from t_country where f_counid='$dest'";
														   $fet1 = mysql_query($sel1);
														   $fetc1 = mysql_fetch_array($fet1); 
														   $sr=$fetc1['f_country']; 
														  } 
														  ?>
                  <td align="left" valign="middle"><span class="tttxl">:<?php echo $sr;?></span></td>
                </tr>
                <tr>
                  <td height="30" align="left" valign="middle"><span class="formtxt">Forwading No</span></td>
                  <td align="left" valign="middle" class="tttxl">:<input type="text" name="frwno" id="frwno" value="<?php echo $fwdn;?>"></td>
                  <td align="left" valign="middle"><span class="formtxt">Forwading Site</span></td><input type="hidden" name="shid" id="shid" value="<?php echo $shid; ?>">
                  <td align="left" valign="middle"><span class="tttxl">:<input type="text" name="frwsit" id="frwsit" value="<?php echo $fsit;?>"></span></td>
                </tr>

                <tr>
                  <td height="10" align="left" valign="middle">&nbsp;</td>
                  <td height="10" align="left" valign="middle">&nbsp;</td>
                  <td height="10" align="left" valign="middle">&nbsp;</td>
                  <td height="10" align="left" valign="middle">&nbsp;</td>
                </tr>
              </table></td>
              </tr>
            <tr>
              <td width="52" height="10" align="left" valign="top">&nbsp;</td>
              <td width="153" height="10" align="left" valign="top">&nbsp;</td>
              <td height="10" colspan="2" align="left" valign="top">&nbsp;</td>
              <td width="226" height="10" align="left" valign="top">&nbsp;</td>
              <td width="155" height="10" align="left" valign="top">&nbsp;</td>
            </tr>
            <tr><?php
            $sqry="select * from t_transac_details where f_awb_no='".$_REQUEST['id']."'";
				$req=mysql_query($sqry);
			?>
              <td height="30" align="center" valign="top" class="formtxt">Delete</td>
              <td align="center" valign="top" class="formtxt">Date</td>
              <td width="95" align="center" valign="top" class="formtxt">Time</td>
              <td width="119" align="center" valign="top" class="formtxt">Location</td>
              <td align="center" valign="top" class="formtxt">Status</td>
              <td align="center" valign="top" class="formtxt">Signed By </td>
            </tr>
			<?php 
			
				while($rq = mysql_fetch_array($req))
				{				
				$aid=$rq['f_id'];
				$da=$rq['f_indate'];
				$ti=$rq['f_time'];
				$loc=$rq['f_location'];
				$sta=$rq['f_tran_status'];
				$si=$rq['f_sign_by'];
				$del = $rq['f_trans_id'];
			
			?>
            <tr>
              <td height="30" align="center" valign="middle" class="tttxc">
			  <input name="track[]" type="checkbox" id="track" value="<?php echo $del;?>" />			  </td>
              <td align="center" valign="middle" class="tttxc"><?php echo $da;?></td>
              <td align="center" valign="middle" class="tttxc"><?php echo $ti;?></td>
              <td align="center" valign="middle" class="tttxc"><?php echo $loc;?></td>
              <td align="center" valign="middle" class="tttxc"><?php echo $sta;?></td>
              <td align="center" valign="middle" class="tttxc"><?php echo $si;?></td>
            </tr>
			<?php
			}
			if($sta != "Delivered"){
			?>
            <tr>
              <td height="30" align="center" valign="middle"><label></label></td>
              <td align="center" valign="middle"><input name="tdat" type="text" id="tdat" size="10" />
				  <script language="JavaScript" type="text/javascript">                                
									new tcal ({                                
									// form name                                
									'formname': 'form1',                                
									// input name                                
									'controlname': 'tdat'                                
									});                                 
				  </script>			  </td>
              <td align="center" valign="middle"><input name="ttime" type="text" id="ttime" size="10" /></td>
              <td align="center" valign="middle"><input name="loca" type="text" id="loca" size="10" /></td>
              <td align="center" valign="middle"><select name="statu" id="statu">
                               <option value="" selected="selected">-[select]-</option>
                      <option value="Alternative Address Needed">Alternative Address Needed</option>
                      <option value="Arrived Hub">Arrived Hub</option>
                      <option value="Conduct Local Office">Conduct Local Office</option>
                      <option value="Customs Cleared">Customs Cleared</option>
                      <option value="Delivered">Delivered</option>
                      <option value="Delivery Attempted">Delivery Attempted</option>
                      <option value="Door Lock">Door Lock</option>
                      <option value="In Transit">In Transit</option>
                      <option value="Misrouted">Misrouted</option>
                      <option value="Out For Delivery">Out For Delivery</option>
                      <option value="Picked Up">Picked Up</option>
                      <option value="Sent To Destination">Sent To Destination</option>
                      <option value="Under Customs Clearence">Under Customs Clearence</option>
                      <option value="Wrong Address">Wrong Address</option>
                      <option value="Delay Beyond Control">Delay Beyond Control</option>
                      <option value="Clerance Delay">Clerance Delay</option>
                      <option value="Forwarding Delay">Forwarding Delay</option>
                      <option value="Insufficient Address">Insufficient Address</option>
                      <option value="Held For Payment">Held For Payment</option>
                      <option value="Received After Cut Off">Received After Cut Off</option>
                      <option value="Forwarded To Destination">Forwarded To Destination</option>
                      <option value="Door Locked">Door Locked</option>
                      <option value="Customer Not Available">Customer Not Available</option>
                  </select></td>
              <td align="center" valign="middle">
			  <input name="sign" type="text" id="sign" size="10" />			  </td>
            </tr>
			
			
            <tr>
              <td height="10" align="left" valign="top">&nbsp;</td>
              <td height="10" align="left" valign="top">&nbsp;</td>
              <td height="10" align="left" valign="top">&nbsp;</td>
              <td height="10" align="left" valign="top">&nbsp;</td>
              <td height="10" align="left" valign="top">&nbsp;</td>
              <td align="left" valign="top">&nbsp;</td>
            </tr>
            <tr>
              <td height="30" align="left" valign="top"><label></label></td>
              <td align="left" valign="top"><input name="ckdel" type="submit" id="ckdel" value="Delete" ></td>
              <td align="left" valign="top">&nbsp;</td>
              <td align="left" valign="top"><label>
                <input name="savetrack" type="submit" id="savetrack" value="Save"/>
              </label></td>
              <td align="left" valign="top">&nbsp;</td>
              <td align="left" valign="top">&nbsp;</td>
            </tr>
			<?php
			}
			
			?>
          </table>
        </form>
          </td>
        <td align="left" valign="top" class="tbritbg">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tbdowlft">&nbsp;</td>
        <td align="center" valign="middle" class="tbdowbg">&nbsp;</td>
        <td align="left" valign="top" class="tbdowrit">&nbsp;</td>
      </tr>
    </table></td>
  </tr>
  <tr>
    <td align="center" valign="top" height="10"></td>
  </tr>
  <tr>
    <td align="center" valign="top"><?php include("admin_footer.php");?></td>
  </tr>
</table>
</body>
</html>
